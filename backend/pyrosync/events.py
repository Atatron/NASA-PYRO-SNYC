"""Stages 1 and 2 of the MODIS-VIIRS comparison: observation events, matches and evidence nearby.

The definitions are in the head of `harmonize.py`. Until UI 2.0 the database worked this out row by row and handed 1.6 million
event records to Python, which stopped the read-only demo for lack of memory. The same steps on the in-memory columns need about
a tenth of the memory and time; `tests/test_columns.py` compares them with the SQL.
"""
from __future__ import annotations

from collections.abc import Iterator
from dataclasses import dataclass, field
from datetime import timedelta

import numpy as np

from . import columns as C

_TIME = 26                  # bits for minutes since 1970: enough until the year 2097
_PAIRS_AT_ONCE = 2_000_000  # event-box comparisons per step


@dataclass(frozen=True)
class Events:
    """One entry per observation event, numbered by (sensor, time, cell, platform), and the accepted matches."""
    sensor: np.ndarray = field(repr=False)    # 0 = MODIS, 1 = VIIRS
    platform: np.ndarray = field(repr=False)  # index into columns.PLATFORMS
    ci: np.ndarray = field(repr=False)
    cj: np.ndarray = field(repr=False)
    t0: np.ndarray = field(repr=False)        # first acquisition, minutes since 1970 (UTC)
    n: np.ndarray = field(repr=False)         # detections of that platform in the cell during the event
    frp: np.ndarray = field(repr=False)       # their summed radiative power in MW; a missing value counts as 0
    near: np.ndarray = field(repr=False)      # the other instrument reported a detection nearby at about the same time
    m: np.ndarray = field(repr=False)         # matched MODIS events ...
    v: np.ndarray = field(repr=False)         # ... their VIIRS partners ...
    dt: np.ndarray = field(repr=False)        # ... and the minutes between them, in the order of matching
    candidates: int = 0                       # pairs within the tolerance before matching

    def __len__(self) -> int:
        return len(self.sensor)


def greedy_match(pairs) -> list[tuple]:
    """One-to-one deterministic matching. `pairs` must already be sorted by priority; first come, first served."""
    used_m: set = set()
    used_v: set = set()
    out = []
    for p in pairs:
        mid, vid = p[0], p[1]
        if mid in used_m or vid in used_v:
            continue
        used_m.add(mid)
        used_v.add(vid)
        out.append(p)
    return out


def _runs(starts: np.ndarray, counts: np.ndarray) -> np.ndarray:
    """starts[0], starts[0] + 1, ... (counts[0] of them), then the same for the next one."""
    ends = np.cumsum(counts)
    return np.arange(ends[-1] if len(ends) else 0) - np.repeat(ends - counts - starts, counts)


def _group(filters, r: int, gap_min: int) -> dict[str, np.ndarray]:
    """Detections of one platform in one cell form an event as long as they follow each other within `gap_min` minutes."""
    p = C.Picked(C.select(filters))
    cells = (36_000_000 // r) * (18_000_000 // r)
    key = p.cell(r)
    key += p.platform.astype(np.int64) * cells
    key <<= _TIME
    key |= p.minute
    order = np.argsort(key, kind="stable")
    key = key[order]
    place, minute = key >> _TIME, key & ((1 << _TIME) - 1)
    new = np.ones(len(key), bool)
    new[1:] = (place[1:] != place[:-1]) | (minute[1:] - minute[:-1] > gap_min)
    start = np.flatnonzero(new)
    frp = p.frp[order].astype(np.int64)
    frp[frp == C.FRP_MISSING] = 0
    platform, cell = np.divmod(place[start], cells)
    return {"platform": platform.astype(np.uint8), "cell": cell, "t0": minute[start], "n": np.diff(np.append(start, len(key))),
            "frp": (np.add.reduceat(frp, start) if len(start) else np.zeros(0, np.int64)) / C.FRP_UNITS}


def _candidates(sensor: np.ndarray, cell: np.ndarray, t0: np.ndarray, tol: int) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Every MODIS and VIIRS event in the same cell within the tolerance, in the order in which they are matched."""
    modis, viirs = np.flatnonzero(sensor == 0), np.flatnonzero(sensor == 1)
    key = cell << _TIME | t0
    viirs = viirs[np.argsort(key[viirs], kind="stable")]
    lo = np.searchsorted(key[viirs], key[modis] - tol, "left")
    many = np.searchsorted(key[viirs], key[modis] + tol, "right") - lo
    m, v = np.repeat(modis, many), viirs[_runs(lo, many)]
    dt = np.abs(t0[v] - t0[m])
    order = np.lexsort((v, m, cell[m], t0[v], t0[m], dt))
    return m[order], v[order], dt[order]


def _reach(index: np.ndarray, grid_deg: float, origin: float, boxes: int, limit: float) -> tuple[np.ndarray, np.ndarray]:
    """First and last half-degree box whose centre lies within `limit` degrees of the centre of each cell row (or column)."""
    distinct, of = np.unique(index, return_inverse=True)
    centre = np.round(origin + (distinct + 0.5) * grid_deg, 6)
    ok = np.abs(np.arange(boxes) / 2 + origin + 0.25 - centre[:, None]) <= limit
    return ok.argmax(axis=1)[of], (boxes - 1 - ok[:, ::-1].argmax(axis=1))[of]


def _seen_nearby(filters, e: dict[str, np.ndarray], cfg) -> np.ndarray:
    """For every event, does the OTHER instrument report any detection nearby in time and space?

    Uses all valid detections of the selected platforms (any quality, any type, no area), because a swath is far larger than any
    area. They are reduced to half-degree boxes per minute; |Δlat| and |Δlon| to the box centre may be at most radius + 0.25°."""
    c = C.columns()
    everywhere = filters.model_copy(update={"aoi": "none"})
    hit = C.select(everywhere, filters.start - timedelta(days=1), filters.end + timedelta(days=1), quality=False)
    p = C.Picked(hit)
    box = (c.lat[hit] + 9_000_000) // 50_000 << 10 | (c.lon[hit] + 18_000_000) // 50_000
    key = C.tally(((p.platform >= 2).astype(np.int64) << _TIME | p.minute) << 19 | box)[0]
    at, box = key >> 19 & ((1 << _TIME) - 1), key & ((1 << 19) - 1)
    split = int(np.searchsorted(key, 1 << (_TIME + 19)))  # MODIS boxes come first
    limit = cfg.evidence_radius_deg + 0.25
    south, north = _reach(e["cj"], cfg.unit_grid, -90, 360, limit)
    west, east = _reach(e["ci"], cfg.unit_grid, -180, 720, limit)
    near = np.zeros(len(e["t0"]), bool)
    for sensor, (a, b) in ((0, (split, len(key))), (1, (0, split))):
        ev = np.flatnonzero(e["sensor"] == sensor)
        lo = a + np.searchsorted(at[a:b], e["t0"][ev] - cfg.tolerance_min, "left")
        many = a + np.searchsorted(at[a:b], e["t0"][ev] + cfg.tolerance_min, "right") - lo
        # events that look at the same boxes over the same reach get one answer
        ask = (lo, many, south[ev], north[ev], west[ev], east[ev])
        _, one, of = np.unique(_one_number(*ask), return_index=True, return_inverse=True)
        near[ev] = _any_box(box >> 10, box & 1023, *(x[one] for x in ask))[of]
    return near


def _one_number(*columns: np.ndarray) -> np.ndarray:
    """A number per row that differs whenever the row differs."""
    key, span = np.zeros(len(columns[0]), np.int64), 1
    for x in columns:
        low = int(x.min()) if len(x) else 0
        size = int(x.max()) - low + 1 if len(x) else 1
        if span * size >= 1 << 62:  # out of digits: number the rows seen so far afresh
            seen, key = np.unique(key, return_inverse=True)
            span = len(seen)
        key, span = key * size + (x - low), span * size
    return key


def _any_box(row, col, lo, many, south, north, west, east) -> np.ndarray:
    """Per question: does one of the boxes lo ... lo + many lie within the reach?"""
    out = np.zeros(len(lo), bool)
    until = np.cumsum(many)
    a = 0
    while a < len(lo):
        b = max(a + 1, int(np.searchsorted(until, (until[a - 1] if a else 0) + _PAIRS_AT_ONCE, "right")))
        at, of = _runs(lo[a:b], many[a:b]), np.repeat(np.arange(a, b), many[a:b])
        y, x = row[at], col[at]
        out[of[(y >= south[of]) & (y <= north[of]) & (x >= west[of]) & (x <= east[of])]] = True
        a = b
    return out


def observe(filters, cfg, gap_min: int) -> Events:
    """Stages 1 and 2 for filters that already name the platforms of the comparison."""
    r = int(round(cfg.unit_grid * 100_000))
    e = _group(filters, r, gap_min)
    sensor = (e["platform"] >= 2).astype(np.int8)
    rank = np.array([1, 0, 0, 0, 0], np.int64)[e["platform"]]  # Aqua before Terra
    order = np.lexsort((rank, e["cell"], e["t0"], sensor))
    e = {k: v[order] for k, v in e.items()} | {"sensor": sensor[order]}
    cj, ci = np.divmod(e["cell"], 36_000_000 // r)
    e |= {"ci": ci.astype(np.int32), "cj": cj.astype(np.int32)}
    m, v, dt = _candidates(e["sensor"], e["cell"], e["t0"], cfg.tolerance_min)
    matched = np.array(greedy_match(zip(m.tolist(), v.tolist(), dt.tolist())), np.int64).reshape(-1, 3)
    return Events(sensor=e["sensor"], platform=e["platform"], ci=e["ci"], cj=e["cj"], t0=e["t0"].astype(np.int32), n=e["n"].astype(np.int32),
                  frp=e["frp"], near=_seen_nearby(filters, e, cfg), m=matched[:, 0], v=matched[:, 1], dt=matched[:, 2], candidates=len(m))


CLASSES = ["matched", "modis_only_proxy", "viirs_only_proxy"]  # in alphabetical order, which is their sorting order


class Units:
    """Comparison units as columns: matches, and one-sided events with evidence nearby. Reads like a list of records."""

    def __init__(self, events: Events, frp: bool, grid_deg: float, classes: set[str]) -> None:
        e = events
        alone = np.ones(len(e), bool)
        alone[e.m] = alone[e.v] = False
        one = np.flatnonzero(alone & e.near) if len(classes) > 1 else np.zeros(0, np.int64)
        modis, viirs = one[e.sensor[one] == 0], one[e.sensor[one] == 1]
        none = np.full(len(one), -1)
        self.kind = np.repeat(np.arange(3, dtype=np.int8), [len(e.m), len(modis), len(viirs)])
        self.m = np.concatenate([e.m, modis, none[:len(viirs)]])
        self.v = np.concatenate([e.v, none[:len(modis)], viirs])
        self.dt = np.concatenate([e.dt.astype(float), np.full(len(one), np.nan)])
        here = np.where(self.m >= 0, self.m, self.v)
        self.t, self.ci, self.cj = e.t0[here], e.ci[here], e.cj[here]
        order = np.lexsort((self.kind, self.ci, self.cj, self.t))
        for name in ("kind", "m", "v", "dt", "t", "ci", "cj"):
            setattr(self, name, getattr(self, name)[order])
        value = e.frp if frp else e.n.astype(float)
        self.M = np.where(self.m >= 0, value[self.m], 0.0) if len(e) else np.zeros(0)
        self.V = np.where(self.v >= 0, value[self.v], 0.0) if len(e) else np.zeros(0)
        self.day = self.t // 1440
        self.test: np.ndarray | None = None   # held out? None until the units have been split
        self._events, self._grid = events, grid_deg

    def __len__(self) -> int:
        return len(self.t)

    def __getitem__(self, i: int) -> dict:
        e, m, v = self._events, int(self.m[i]), int(self.v[i])
        ci, cj = int(self.ci[i]), int(self.cj[i])
        r = int(round(self._grid * 100_000))
        when = C.moment(self.t[i])
        unit = {"class": CLASSES[self.kind[i]], "cid": cj * (36_000_000 // r) + ci, "ci": ci, "cj": cj,
                "lon": round(-180 + (ci + 0.5) * self._grid, 6), "lat": round(-90 + (cj + 0.5) * self._grid, 6),
                "modis_platform": C.PLATFORMS[e.platform[m]] if m >= 0 else None, "t_modis": C.moment(e.t0[m]) if m >= 0 else None,
                "t_viirs": C.moment(e.t0[v]) if v >= 0 else None, "dt_min": float(self.dt[i]) if self.kind[i] == 0 else None,
                "M": float(self.M[i]), "V": float(self.V[i]), "M_n": int(e.n[m]) if m >= 0 else 0, "V_n": int(e.n[v]) if v >= 0 else 0,
                "t": when, "date": when.date()}
        return unit if self.test is None else unit | {"set": "test" if self.test[i] else "train"}

    def __iter__(self) -> Iterator[dict]:
        return (self[i] for i in range(len(self)))
