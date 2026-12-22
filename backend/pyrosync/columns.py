"""The columns that counting needs, held in memory (UI 2.0).

Every count in this application is a filter, a grouping and a sum over the same few narrow columns. Asking the database for them
joined up to 8.8 million stored area rows and sorted millions of records on disk for each question. The read-only demo has 1 GB for
the database and about 160 MB of temporary disk, so questions about the whole country failed there or stopped the server. Here a
column is one array with one entry per record id, read once per dataset revision (about 18 bytes a record in all), and an area is
one bit per record.

The rules are those the SQL stated before: `tests/sql_reference.py` keeps it, `tests/test_columns.py` asks both and compares.
"""
from __future__ import annotations

import math
import threading
from collections import OrderedDict
from datetime import date, datetime, timedelta
from functools import cached_property

import numpy as np
import shapely

from . import aoi as A
from . import cache
from . import normalize as N
from .db import cursor, get_revision

PLATFORMS = ["Terra", "Aqua", "N20", "N21", "SNPP"]  # the order of query.ALL_PLATFORMS
SERIES_OF = np.array([N.SERIES.index(N.PLATFORM_SERIES[p]) for p in PLATFORMS], np.uint8)
VIIRS_CONF = ["low", "nominal", "high"]
EPOCH = date(1970, 1, 1)
CHUNK = 1_000_000          # records read at a time
AREAS_MAX = 32             # areas kept as bits, 1.4 MB each for the full archive
FRP_UNITS = 10_000         # radiative power is kept in units of 0.0001 MW, so sums are exact
FRP_MISSING = np.iinfo(np.int32).min

# One 16-bit code says everything the quality filters look at: platform, confidence, type of source, day or night.
_CONF, _KIND, _LIGHT = 102, 5, 4   # confidence 0-100 (MODIS) or a class (VIIRS), 101 = none; type 0-3, 4 = unknown; D, N, none, other
_CODES = len(PLATFORMS) * _CONF * _KIND * _LIGHT
HOLE = 65535                       # no valid record has this id (deleted, or replaced by a later version)
_code = np.arange(_CODES)
_platform = _code // (_CONF * _KIND * _LIGHT)
_conf = _code // (_KIND * _LIGHT) % _CONF
_kind = _code // _LIGHT % _KIND
_light = _code % _LIGHT

_CASE = "CASE platform " + " ".join(f"WHEN '{p}' THEN {i}" for i, p in enumerate(PLATFORMS)) + " END"
_GROUPS = {
    "code": {"day": ("coalesce(TRY_CAST(date_diff('day', DATE '1970-01-01', acq_date) AS USMALLINT), 0)", np.uint16),  # 0 for a date no question reaches
             "code": (f"""coalesce((({_CASE}) * {_CONF}
                 + CASE WHEN instrument = 'MODIS' THEN coalesce(conf_num, {_CONF - 1}) WHEN conf_cat = 'low' THEN 0 WHEN conf_cat = 'nominal' THEN 1 ELSE 2 END)
                 * {_KIND * _LIGHT} + CASE WHEN type_code BETWEEN 0 AND 3 THEN type_code ELSE 4 END * {_LIGHT}
                 + CASE WHEN daynight IS NULL THEN 2 WHEN daynight = 'D' THEN 0 WHEN daynight = 'N' THEN 1 ELSE 3 END, {HOLE})::USMALLINT""", np.uint16)},
    "place": {"lon": ("lon_e5", np.int32), "lat": ("lat_e5", np.int32)},
    "minute": {"minute": ("(extract(hour FROM acq_ts) * 60 + extract(minute FROM acq_ts))::USMALLINT", np.uint16)},
    "power": {"frp": (f"coalesce(TRY_CAST(round(frp * {FRP_UNITS}) AS INTEGER), {FRP_MISSING})", np.int32)},
}
_GROUP_OF = {name: group for group, names in _GROUPS.items() for name in names}


def day_number(d: date) -> int:
    return (d - EPOCH).days


def date_of(day: int) -> date:
    return EPOCH + timedelta(days=int(day))


def moment(minute: int) -> datetime:
    """The UTC time of a minute counted from 1970."""
    return datetime(1970, 1, 1) + timedelta(minutes=int(minute))


class Columns:
    """The columns of one dataset revision. Position = record id - `first`; a column is read when it is first asked for."""

    def __init__(self, revision: int) -> None:
        self.revision = revision
        with cursor() as cur:
            lo, hi = cur.execute("SELECT min(rid), max(rid) FROM observations").fetchone()
        self.first = lo or 0
        self.size = hi - lo + 1 if lo is not None else 0
        self._have: dict[str, np.ndarray] = {}
        self._lock = threading.Lock()

    def __getattr__(self, name: str) -> np.ndarray:
        if name not in _GROUP_OF:
            raise AttributeError(name)
        with self._lock:
            if name not in self._have:
                self._have.update(self._read(_GROUPS[_GROUP_OF[name]]))
            return self._have[name]

    def _read(self, names: dict[str, tuple[str, type]]) -> dict[str, np.ndarray]:
        out = {n: np.full(self.size, HOLE if n == "code" else 0, dtype) for n, (_, dtype) in names.items()}
        picked = ", ".join(f"{sql} AS {n}" for n, (sql, _) in names.items())
        with cursor() as cur:
            for a in range(self.first, self.first + self.size, CHUNK):
                got = cur.execute(f"SELECT rid, {picked} FROM observations WHERE rid BETWEEN ? AND ? AND NOT superseded", [a, min(a + CHUNK, self.first + self.size) - 1]).fetchnumpy()
                at = np.asarray(got["rid"]) - self.first
                for n in names:
                    out[n][at] = np.asarray(got[n])
        return out


_lock = threading.Lock()
_now: tuple[int, Columns] | None = None
_areas: "OrderedDict[tuple[int, str], np.ndarray]" = OrderedDict()


def columns() -> Columns:
    global _now
    rev = get_revision()
    with _lock:
        if _now is None or _now[0] != rev:
            _now = (rev, Columns(rev))
            _areas.clear()
        return _now[1]


def clear() -> None:
    global _now
    with _lock:
        _now = None
        _areas.clear()


cache._listeners.append(clear)


# ------------------------------------------------------------------ areas
EDGE_TESTS = 300_000_000  # about 3 s on a desktop computer; the outline of Indonesia needs a third of it for the whole archive


def edge_tests(geom: shapely.Geometry, lat: np.ndarray) -> int:
    """How much work it is to place points of these latitudes one by one: for each of them, all edges that pass its latitude."""
    a, b = A.edges(geom)
    low, high = np.sort(np.minimum(a[:, 1], b[:, 1])), np.sort(np.maximum(a[:, 1], b[:, 1]))
    every = max(1, len(lat) // 100_000)  # a sample is enough
    at = lat[::every]
    return int((np.searchsorted(low, at, "right") - np.searchsorted(high, at, "left")).sum()) * every


def _refuse_if_endless(tests: int) -> None:
    if tests > EDGE_TESTS:
        raise A.AOIError("This outline is too detailed for the many detections along it. Simplify it or choose a smaller area.")


def inside(geom: shapely.Geometry, lon_e5: np.ndarray, lat_e5: np.ndarray) -> np.ndarray:
    """Points inside an area or on its edge. Squares wholly inside or outside are settled at once; points are tested one by one only
    where the border runs through their square."""
    w, s, e, n = geom.bounds
    hit = np.zeros(len(lon_e5), bool)
    near = np.flatnonzero((lon_e5 >= math.floor(w * 1e5)) & (lon_e5 <= math.ceil(e * 1e5))
                          & (lat_e5 >= math.floor(s * 1e5)) & (lat_e5 <= math.ceil(n * 1e5)))
    if not len(near):
        return hit
    lon, lat = lon_e5[near] / 1e5, lat_e5[near] / 1e5
    geom = shapely.from_wkb(shapely.to_wkb(geom))  # a copy, because two threads that use one prepared outline crash the process
    shapely.prepare(geom)
    step = max(e - w, n - s, 1e-5) / 200
    col, row = (np.clip(((x - x0) / step).astype(np.int64), 0, 200) for x, x0 in ((lon, w), (lat, s)))
    squares, of = np.unique(row * 201 + col, return_inverse=True)
    x, y = w + (squares % 201) * step, s + (squares // 201) * step
    _refuse_if_endless(3 * edge_tests(geom, y))  # a square takes about three times as long as a point
    slack = step * 1e-6  # a point rounded into the neighbouring square must still find a verdict that holds for it
    box = shapely.box(x - slack, y - slack, x + step + slack, y + step + slack)
    whole, touched = shapely.contains_properly(geom, box), shapely.intersects(geom, box)
    hit[near[whole[of]]] = True
    border = np.flatnonzero((touched & ~whole)[of])
    _refuse_if_endless(edge_tests(geom, lat[border]))
    hit[near[border]] = shapely.intersects_xy(geom, lon[border], lat[border])
    return hit


def _stored(aoi_id: str, c: Columns) -> np.ndarray | None:
    """The members of an area that the database brought along (`aoi.ensure_members`), if they belong to this revision."""
    with cursor() as cur:
        st = cur.execute("SELECT revision FROM aoi_cache_state WHERE aoi_id = ?", [aoi_id]).fetchone()
        if not st or st[0] != get_revision(cur):
            return None
        hit = np.zeros(c.size, bool)
        hit[np.asarray(cur.execute("SELECT rid FROM aoi_members WHERE aoi_id = ?", [aoi_id]).fetchnumpy()["rid"]) - c.first] = True
        return hit


def members(aoi_id: str) -> np.ndarray:
    """Which records lie in the area: one truth value per record id."""
    c = columns()
    key = (c.revision, aoi_id)
    with _lock:
        bits = _areas.get(key)
        if bits is not None:
            _areas.move_to_end(key)
    if bits is None:
        geom = A.get_geometry(aoi_id)
        hit = _stored(aoi_id, c)
        bits = np.packbits(inside(geom, c.lon, c.lat) if hit is None else hit)
        with _lock:
            _areas[key] = bits
            while len(_areas) > AREAS_MAX:
                _areas.popitem(last=False)
    return np.unpackbits(bits, count=c.size).view(bool)


# ------------------------------------------------------------------ filters
def _allowed(f, quality: bool) -> np.ndarray:
    """For every possible code: does it pass the filters?"""
    ok = np.isin(_platform, [PLATFORMS.index(p) for p in f.platforms])
    if quality:
        modis = _platform < 2
        ok &= np.where(modis, (_conf < _CONF - 1) & (_conf >= f.modis_min_conf), np.isin(_conf, [VIIRS_CONF.index(c) for c in f.viirs_conf]))
        ok &= np.isin(_kind, [4 if t == "unknown" else int(t) for t in f.types])
        ok &= np.isin(_light, [2] + ["DN".index(x) for x in f.daynight]) if f.daynight else False
    table = np.zeros(HOLE + 1, bool)
    table[:_CODES] = ok
    return table


def select(f, start: date | None = None, end: date | None = None, *, quality: bool = True) -> np.ndarray:
    """The records that pass the filters, the area and the dates: one truth value per record id."""
    c = columns()
    hit = _allowed(f, quality)[c.code]
    first, last = day_number(start or f.start), day_number(end or f.end)
    if last < first or last < 0:
        return np.zeros(c.size, bool)
    hit &= c.day >= max(first, 0)
    hit &= c.day <= min(last, HOLE)
    if f.aoi and f.aoi != "none":
        hit &= members(f.aoi)
    return hit


def in_box(hit: np.ndarray, bbox) -> np.ndarray:
    """Keep the selected records inside west, south, east, north (edges included)."""
    if not bbox:
        return hit
    c, at = columns(), np.flatnonzero(hit)
    lon, lat = c.lon[at] / 1e5, c.lat[at] / 1e5
    w, s, e, n = bbox
    out = np.zeros(len(hit), bool)
    out[at[(lon >= w) & (lon <= e) & (lat >= s) & (lat <= n)]] = True
    return out


def record_ids(hit: np.ndarray) -> np.ndarray:
    return np.flatnonzero(hit) + columns().first


def in_time_order(hit: np.ndarray) -> np.ndarray:
    """Record ids by acquisition time, then id."""
    c, at = columns(), np.flatnonzero(hit)
    when = c.day[at].astype(np.int64) * 1440 + c.minute[at]
    return at[np.argsort(when, kind="stable")] + c.first


class Picked:
    """The columns of the selected records only, each cut out when it is first used."""

    def __init__(self, hit: np.ndarray) -> None:
        self._hit, self._c = hit, columns()

    def __len__(self) -> int:
        return int(np.count_nonzero(self._hit))

    @cached_property
    def day(self) -> np.ndarray:
        return self._c.day[self._hit].astype(np.int32)

    @cached_property
    def minute(self) -> np.ndarray:
        """Minutes since 1970 (UTC)."""
        return self.day * 1440 + self._c.minute[self._hit]

    @cached_property
    def _code(self) -> np.ndarray:
        return self._c.code[self._hit]

    @cached_property
    def platform(self) -> np.ndarray:
        return _platform.astype(np.uint8)[self._code]

    @cached_property
    def series(self) -> np.ndarray:
        return SERIES_OF[self.platform]

    @cached_property
    def light(self) -> np.ndarray:
        """0 = day, 1 = night, 2 or 3 = neither stated."""
        return _light.astype(np.uint8)[self._code]

    @cached_property
    def frp(self) -> np.ndarray:
        return self._c.frp[self._hit]

    def squares(self, r: int) -> tuple[np.ndarray, np.ndarray]:
        """Column and row on the world grid of cells `r` hundred-thousandths of a degree wide (the last ones include 180° and 90°)."""
        col, row = self._c.lon[self._hit] + 18_000_000, self._c.lat[self._hit] + 9_000_000
        col //= r
        row //= r
        return np.minimum(col, 36_000_000 // r - 1), np.minimum(row, 18_000_000 // r - 1)

    def cell(self, r: int) -> np.ndarray:
        """One number per cell: row * columns + column."""
        col, row = self.squares(r)
        return row.astype(np.int64) * (36_000_000 // r) + col


# ------------------------------------------------------------------ grouping
def edges(sorted_keys: np.ndarray) -> np.ndarray:
    """Where a new key starts in a sorted array."""
    if not len(sorted_keys):
        return np.zeros(0, np.int64)
    return np.flatnonzero(np.concatenate(([True], sorted_keys[1:] != sorted_keys[:-1])))


def tally(keys: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """The different keys in rising order and how often each occurs. Sorts `keys` in place."""
    keys.sort()
    at = edges(keys)
    return keys[at], np.diff(np.append(at, len(keys)))


def distinct_cells(group: np.ndarray, picked: Picked, r: int, groups: int) -> tuple[np.ndarray, np.ndarray]:
    """Per group: the occupied cells of each series (groups x series) and the cells occupied by any of them."""
    kinds, cells = len(N.SERIES), (36_000_000 // r) * (18_000_000 // r)
    keys = picked.cell(r)
    keys += group.astype(np.int64) * cells
    keys *= kinds
    keys += picked.series
    keys.sort()
    keys = keys[edges(keys)]
    place, series = np.divmod(keys, kinds)
    each = np.bincount(place // cells * kinds + series, minlength=groups * kinds).reshape(groups, kinds)
    return each, np.bincount(place[edges(place)] // cells, minlength=groups)


def power_by_group(group: np.ndarray, frp: np.ndarray, groups: int) -> dict[str, np.ndarray]:
    """Radiative power (MW) per group: how many records state it, their sum, mean, maximum and median (NaN where none does)."""
    known = frp != FRP_MISSING
    keys = group[known].astype(np.int64) << 32 | (frp[known].astype(np.int64) + (1 << 31))
    keys.sort()
    value = (keys & 0xFFFFFFFF) - (1 << 31)
    n = np.bincount(keys >> 32, minlength=groups)
    stop = np.cumsum(n)
    start = stop - n
    has = n > 0
    out = {k: np.full(groups, math.nan) for k in ("sum", "mean", "max", "median")}
    if has.any():
        total = np.add.reduceat(value, start[has])
        out["sum"][has] = total / FRP_UNITS
        out["mean"][has] = total / n[has] / FRP_UNITS
        out["max"][has] = value[stop[has] - 1] / FRP_UNITS
        out["median"][has] = (value[start[has] + (n[has] - 1) // 2] + value[start[has] + n[has] // 2]) / 2 / FRP_UNITS
    return {"n": n, **out}
