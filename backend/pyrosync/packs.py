"""Static record packs (added in 2.0): the imported archive as small binary files a browser can read without the API.

    python -m pyrosync.cli packs --out ../frontend/public/record

Why: the hosted demo needs about 20 s to load its database after a cold start. The globe, the opening and the calendar
matrix read these files instead, so they appear at once. The packs hold the same rows and the same numbers as the API:
daily totals and fused values are produced by `query` and `fusion`, never recomputed with other rules.

Files (all little-endian):

* manifest.json            dataset revision, date range, regions, month index, encodings;
* months/YYYY-MM.bin       every detection of the month. `PYR2`, u8 ndays, then ndays x (u32 rows, u32 bytes), then one
                           gzip block per day with the columns of `DETECTION_COLUMNS`;
* daily/<region>.bin       gzip: u16 detections[5 platforms][days], u8 known-platform bitmask[days], f32 fused[days];
* pulse.bin                gzip: MODIS detections per 0.1 degree cell and month (sparse), for the record time-lapse;
* regions.json             outlines for drawing only (statistics use the boundaries themselves), with areas. Rings in steps of
                           1/1000 degree: the first point, then the way from each point to the next;
* climate.json             ONI and DMI per year with the phase of the dry season, and where the tables come from;
* tests/<region>.bin       gzip JSON: how well the harmonized scale holds in this area (`fusion.report`, `left_out`, `regional`);
* tests/pair.bin           gzip JSON: one finished comparison of S-NPP with Aqua, fire by fire and per day;
* answers/<region>.bin     gzip JSON: what the API says to the questions that the pages ask before a visitor changes anything;
* history/<region>.bin     the same for the table of all months and years, which is larger and asked for less often;
* counts/<region>.bin      the same for the daily counts, cells and fire power of every sensor in the last year.

Coordinates are stored in steps of 1/1300 degree of longitude and 1/3400 degree of latitude (about 85 m x 33 m, well inside
one 375 m pixel). The steps divide every 0.01 degree cell evenly and values are rounded down, so a detection stays in the
same grid cell as in the API at every grid size. FRP is stored on a 256-step log scale (4.6 % steps).
"""
from __future__ import annotations

import gzip
import hashlib
import json
import shutil
import struct
from datetime import date, timedelta
from pathlib import Path

import numpy as np
import shapely

from . import aoi as A
from . import climate, fusion
from . import columns as C
from . import query as Q
from .config import APP_VERSION
from .db import cursor, get_revision

FORMAT_VERSION = 1
MAGIC = b"PYR2"
PLATFORMS = ["Terra", "Aqua", "SNPP", "N20", "N21"]
BOX = (94.0, -12.0, 142.0, 7.0)  # west, south, east, north: the extent of the FIRMS request
LON_PER_DEG, LAT_PER_DEG = 1300, 3400  # storage steps per degree: 13 and 34 per 0.01 degree cell
FRP_MIN, FRP_MAX = 0.1, 10_000.0
TYPE_UNKNOWN = 4
GROUPS = ["indonesia", "sumatra", "kalimantan"]
PULSE_STEP = 0.1
OUTLINE_PER_DEGREE = 1000  # drawing steps per degree, about 110 m each; the boundaries themselves are good to 0.002 degrees

# name, dtype, delta-coded. Delta coding (difference to the previous row, wrapping) makes sorted columns compress well.
DETECTION_COLUMNS = [("lon", "<u2", False), ("lat", "<u2", True), ("minute", "<u2", True), ("frp", "u1", False),
                     ("conf", "u1", False), ("flags", "u1", False), ("groups", "u1", False), ("province", "u1", False)]


def quantize(e5: np.ndarray, origin: float, per_degree: int) -> np.ndarray:
    """Integer 1e-5 degree coordinates to storage steps, rounding down so that no detection changes its grid cell."""
    steps = (e5.astype("<i8") - round(origin * 100_000)) * per_degree // 100_000
    if len(steps) and (steps.min() < 0 or steps.max() > 65535):
        raise ValueError("a detection lies outside the packed area")
    return steps.astype("<u2")


def quantize_frp(frp: np.ndarray) -> np.ndarray:
    """0 means no radiative power reported; 1..255 is a log scale from 0.1 MW to 10,000 MW."""
    safe = np.clip(frp, FRP_MIN, FRP_MAX)
    step = np.log(safe / FRP_MIN) / np.log(FRP_MAX / FRP_MIN)
    return np.where(frp > 0, 1 + np.round(step * 254), 0).astype("u1")


def encode_block(columns: dict[str, np.ndarray]) -> bytes:
    """One day of detections: optional delta coding, then high and low bytes stored apart, then gzip."""
    parts: list[bytes] = []
    for name, dtype, delta in DETECTION_COLUMNS:
        col = columns[name].astype(dtype)
        if delta and len(col):
            col = np.diff(col, prepend=col.dtype.type(0)).astype(dtype)
        if col.itemsize == 2:
            pairs = col.view("u1").reshape(-1, 2)
            parts += [pairs[:, 0].tobytes(), pairs[:, 1].tobytes()]
        else:
            parts.append(col.tobytes())
    return gzip.compress(b"".join(parts), 9, mtime=0)


def decode_block(blob: bytes, n: int) -> dict[str, np.ndarray]:
    """Inverse of `encode_block`; the browser does the same in `frontend/src/record/decode.ts`."""
    raw = np.frombuffer(gzip.decompress(blob), "u1")
    out: dict[str, np.ndarray] = {}
    at = 0
    for name, dtype, delta in DETECTION_COLUMNS:
        if np.dtype(dtype).itemsize == 2:
            col = raw[at:at + n].astype("<u2") | (raw[at + n:at + 2 * n].astype("<u2") << 8)
            at += 2 * n
        else:
            col = raw[at:at + n].copy()
            at += n
        out[name] = np.cumsum(col, dtype=col.dtype) if delta else col
    return out


def _month_starts(first: date, last: date) -> list[date]:
    out = [first.replace(day=1)]
    while (nxt := (out[-1] + timedelta(days=32)).replace(day=1)) <= last:
        out.append(nxt)
    return out


def _region_index() -> tuple[list[tuple[str, shapely.Geometry]], list[tuple[str, shapely.Geometry]]]:
    regs = A.regions()
    provinces = sorted(r for r in regs if regs[r]["properties"]["kind"] == "province")
    for r in regs:
        shapely.prepare(regs[r]["geometry"])
    return [(g, regs[g]["geometry"]) for g in GROUPS], [(p, regs[p]["geometry"]) for p in provinces]


def _inside(geom: shapely.Geometry, lon: np.ndarray, lat: np.ndarray) -> np.ndarray:
    w, s, e, n = geom.bounds
    near = (lon >= w) & (lon <= e) & (lat >= s) & (lat <= n)
    hit = np.zeros(len(lon), bool)
    hit[near] = shapely.intersects_xy(geom, lon[near], lat[near])
    return hit


def _month_columns(start: date, end: date, groups, provinces) -> dict[str, np.ndarray]:
    plat = "CASE platform " + " ".join(f"WHEN '{p}' THEN {i}" for i, p in enumerate(PLATFORMS)) + " END"
    with cursor() as cur:
        r = cur.execute(f"""SELECT acq_date, lon, lat, lon_e5, lat_e5, CAST(acq_hhmm AS INTEGER) AS hhmm, coalesce(frp, 0) AS frp, {plat} AS plat,
                CASE WHEN instrument = 'MODIS' THEN conf_num WHEN conf_cat = 'low' THEN 1 WHEN conf_cat = 'nominal' THEN 2 ELSE 3 END AS conf,
                CASE WHEN daynight = 'N' THEN 1 ELSE 0 END AS night,
                CASE WHEN type_code IN (0, 1, 2, 3) THEN type_code ELSE {TYPE_UNKNOWN} END AS tc
            FROM observations WHERE NOT superseded AND acq_date BETWEEN ? AND ?""", [start, end]).fetchnumpy()
    lon, lat = np.asarray(r["lon"], float), np.asarray(r["lat"], float)
    hhmm = np.asarray(r["hhmm"], int)
    member = np.zeros(len(lon), "u1")
    for bit, (_name, geom) in enumerate(groups):
        member |= (_inside(geom, lon, lat).astype("u1") << bit).astype("u1")
    prov = np.zeros(len(lon), "u1")
    for k, (_name, geom) in enumerate(provinces):
        prov[_inside(geom, lon, lat) & (prov == 0)] = k + 1
    flags = np.asarray(r["plat"], int) | (np.asarray(r["night"], int) << 3) | (np.asarray(r["tc"], int) << 4)
    day = (np.asarray(r["acq_date"], "datetime64[D]") - np.datetime64(start)).astype(int)
    return {"day": day, "lon": quantize(np.asarray(r["lon_e5"]), BOX[0], LON_PER_DEG),
            "lat": quantize(np.asarray(r["lat_e5"]), BOX[1], LAT_PER_DEG),
            "minute": (hhmm // 100 * 60 + hhmm % 100).astype("<u2"), "frp": quantize_frp(np.asarray(r["frp"], float)),
            "conf": np.asarray(r["conf"], int).astype("u1"), "flags": flags.astype("u1"), "groups": member, "province": prov}


def write_months(out: Path, first: date, last: date, log=lambda _m: None) -> list[dict]:
    groups, provinces = _region_index()
    (out / "months").mkdir(parents=True, exist_ok=True)
    index = []
    for start in _month_starts(first, last):
        end = min((start + timedelta(days=32)).replace(day=1) - timedelta(days=1), last)
        cols = _month_columns(start, end, groups, provinces)
        order = np.lexsort((cols["lon"], cols["lat"], cols["minute"], cols["flags"] & 7, cols["day"]))
        cols = {k: v[order] for k, v in cols.items()}
        ndays = (end - start).days + 1
        edges = np.searchsorted(cols["day"], np.arange(ndays + 1))
        head, body = [MAGIC, struct.pack("<B", ndays)], []
        for d in range(ndays):
            a, b = int(edges[d]), int(edges[d + 1])
            blob = encode_block({k: v[a:b] for k, v in cols.items() if k != "day"}) if b > a else b""
            head.append(struct.pack("<II", b - a, len(blob)))
            body.append(blob)
        data = b"".join(head + body)
        (out / "months" / f"{start:%Y-%m}.bin").write_bytes(data)
        index.append({"m": f"{start:%Y-%m}", "n": len(order), "bytes": len(data)})
        log(f"  {start:%Y-%m}: {len(order):,} detections, {len(data) / 1e3:,.0f} KB")
    return index


def write_daily(out: Path, first: date, last: date, region_ids: list[str], log=lambda _m: None) -> dict[str, dict]:
    """Per-platform daily totals, known-platform mask and fused value for the default filters, straight from `fusion`."""
    (out / "daily").mkdir(parents=True, exist_ok=True)
    info = {}
    for rid in region_ids:
        f = Q.Filters(start=first, end=last, aoi=f"region:{rid}")
        arr = fusion.daily_platform_arrays(f)
        like = fusion.daily_like(f)
        counts = np.stack([arr["X"][p] for p in PLATFORMS])
        if counts.max() > 65535:
            raise ValueError(f"{rid}: a daily total does not fit in 16 bits")
        known = sum((arr["K"][p].astype("u1") << i) for i, p in enumerate(PLATFORMS)).astype("u1")
        fused = np.array([np.nan if v is None else v for v in like["series"]["FUSED"]["detections"]], "<f4")
        raw = counts.astype("<u2").tobytes() + known.tobytes() + fused.tobytes()
        blob = gzip.compress(raw, 9, mtime=0)
        (out / "daily" / f"{rid}.bin").write_bytes(blob)
        eff = fusion.effective(f)
        info[rid] = {"bytes": len(blob), "coefficients": {k: round(v, 6) for k, v in eff["coefficients"].items()},
                     "status": eff["status"], "status_label": eff["status_label"], "source": eff["source"]}
        log(f"  daily {rid}: {len(blob) / 1e3:.0f} KB, {eff['status']}")
    return info


# The parts of the fusion report that a reader sees. The rest repeats the request or another part of the report.
REPORT_KEYS = ("method_version", "gate_version", "aoi", "record", "reference", "reference_available", "reference_doc", "equation", "coefficients",
               "eligible", "eligibility_rule", "pairs", "gate", "coverage")
TEST_GRID, TEST_DAYS = 1.0, 20  # size of the checked cells in degrees, and the days with fire that a cell needs


def _six(x):
    """Six significant digits are more than any figure shows, and they halve the files."""
    if isinstance(x, float):
        return float(f"{x:.6g}")
    if isinstance(x, dict):
        return {k: _six(v) for k, v in x.items()}
    return [_six(v) for v in x] if isinstance(x, (list, tuple)) else x


def _write_json(path: Path, body: dict | list) -> int:
    text = json.dumps(_six(body), ensure_ascii=False, separators=(",", ":"), allow_nan=False, default=str)
    blob = gzip.compress(text.encode("utf-8"), 9, mtime=0)
    path.write_bytes(blob)
    return len(blob)


def write_tests(out: Path, first: date, last: date, region_ids: list[str], log=lambda _m: None) -> dict[str, int]:
    """The test of the harmonized scale for every packed area, as the API gives it for the default filters."""
    (out / "tests").mkdir(parents=True, exist_ok=True)
    sizes = {}
    for rid in region_ids:
        f = Q.Filters(start=first, end=last, aoi=f"region:{rid}")
        full = fusion.report(f)
        eff = {k: v for k, v in full["effective"].items() if k not in ("local_gate", "national_gate")}
        checked = {k: v for k, v in full["validation"].items() if k != "gate"}
        body = {"report": {**{k: full[k] for k in REPORT_KEYS}, "validation": checked, "effective": eff},
                "left_out": fusion.left_out(f), "regions": fusion.regional(f, TEST_GRID, TEST_DAYS)}
        sizes[rid] = _write_json(out / "tests" / f"{rid}.bin", body)
        log(f"  test {rid}: {sizes[rid] / 1e3:.0f} KB")
    return sizes


WIDE = ("indonesia", "sumatra", "kalimantan")  # areas that the pages divide into larger squares (WIDE in Where.tsx)


def page_questions(region: str, first: date, last: date) -> list[tuple[str, str, dict[str, str]]]:
    """File, path and parameters of the questions that the pages ask on their own, as the browser sends them."""
    f = Q.Filters(start=first, end=last, aoi=f"region:{region}")
    lists = {k: ",".join(getattr(f, k)) for k in ("platforms", "viirs_conf", "types", "daynight")}
    year, place = {"start": f"{last.year}-01-01", "end": last.isoformat()}, "0.25" if region in WIDE else "0.1"
    until = last - timedelta(days=(last.month, last.day) == (2, 29))
    since = until - timedelta(days=29)
    since += timedelta(days=(since.month, since.day) == (2, 29))
    base = {"modis_min_conf": str(f.modis_min_conf), **lists, "aoi": f.aoi}
    ask = lambda file, path, days, **extra: (file, path, {**days, **base, **extra})
    return [ask("answers", "/api/insights/recurrence", year, grid=place, series="FUSED", chronic_share="0.4"),
            ask("answers", "/api/insights/anomaly_cells", {"start": since.isoformat(), "end": until.isoformat()}, grid=place, series="FUSED"),
            ask("answers", "/api/elevated", year, grid="0.1", series="FUSED", metric="detections", mode="range_percentile", percentile="90", min_days="3", min_activity="1"),
            ask("history", "/api/history", {"start": first.isoformat(), "end": last.isoformat()}, grid="0.1"),
            ask("counts", "/api/daily", year, grid="0.1", fused="true")]


def write_answers(out: Path, first: date, last: date, region_ids: list[str], log=lambda _m: None) -> dict[str, int]:
    """The answers of the API to those questions, so that the pages stand without the server until a visitor changes something."""
    from starlette.testclient import TestClient

    from .api import app
    api, sizes = TestClient(app), {}
    for rid in region_ids:
        files: dict[str, list[dict]] = {}
        for file, path, params in page_questions(rid, first, last):
            r = api.get(path, params=params)
            if r.status_code != 200:
                raise ValueError(f"{rid}: {path} answered {r.status_code}: {r.text[:200]}")
            files.setdefault(file, []).append({"path": path, "params": params, "answer": r.json()})
        for file, found in files.items():
            (out / file).mkdir(parents=True, exist_ok=True)
            sizes[f"{file}/{rid}"] = _write_json(out / file / f"{rid}.bin", found)
        log(f"  answers {rid}: {sum(sizes[f'{file}/{rid}'] for file in files) / 1e3:.0f} KB")
    return sizes


def write_pair(out: Path, region: str = "indonesia") -> int | None:
    """One comparison of two satellites, finished in advance: it takes the server up to a minute. None when the record lacks one of them."""
    from . import aggregate, calibration, harmonize
    records = fusion.platform_records()
    if not {"Aqua", "SNPP"} <= records.keys():
        return None
    start, end = max(records["Aqua"][0], records["SNPP"][0]), min(records["Aqua"][1], records["SNPP"][1])
    if start > end:
        return None
    f, cfg = Q.Filters(start=start, end=end, aoi=f"region:{region}"), harmonize.HarmonizeConfig()
    core = calibration.core(f, cfg)
    run = harmonize.harmonize(f, cfg)
    stage3 = {k: v for k, v in run["stage3"].items() if k != "daily_test"}
    body = {"run": {**run, "stage3": stage3}, "errors": calibration.error_cells(core, 0.5, 20), "daily": aggregate.report(f, cfg, core)}
    (out / "tests").mkdir(parents=True, exist_ok=True)
    return _write_json(out / "tests" / "pair.bin", body)


def write_pulse(out: Path, first: date, last: date) -> dict:
    """MODIS detections per 0.1 degree cell and month. One instrument type only, so months are counted alike."""
    months = _month_starts(first, last)
    ncols = round((BOX[2] - BOX[0]) / PULSE_STEP)
    nrows = round((BOX[3] - BOX[1]) / PULSE_STEP)
    f = Q.Filters(start=first, end=last, platforms=["Terra", "Aqua"])
    hit = C.select(f)
    c, p = C.columns(), C.Picked(hit)
    month_of = np.array([(d.year - first.year) * 12 + d.month - first.month for d in (first + timedelta(days=k) for k in range((last - first).days + 1))])
    row, col = (np.clip(np.floor((x[hit] / 1e5 - x0) / PULSE_STEP).astype(int), 0, k - 1) for x, x0, k in ((c.lat, BOX[1], nrows), (c.lon, BOX[0], ncols)))
    key, n = C.tally(month_of[p.day - C.day_number(first)] * (nrows * ncols) + row * ncols + col)
    m, cell = np.divmod(key, nrows * ncols)
    edges = np.searchsorted(m, np.arange(len(months) + 1)).astype("<u4")
    raw = edges.tobytes() + cell.astype("<u4").tobytes() + np.minimum(n, 65535).astype("<u2").tobytes()
    blob = gzip.compress(raw, 9, mtime=0)
    (out / "pulse.bin").write_bytes(blob)
    return {"months": len(months), "cols": ncols, "rows": nrows, "step": PULSE_STEP, "entries": len(cell), "bytes": len(blob),
            "platforms": ["Terra", "Aqua"], "detections": int(n.sum())}


def _steps(ring) -> list[int]:
    """A ring in whole steps: its first point, then the way from each point to the next. Empty when nothing of it is left at this step."""
    at = np.rint(shapely.get_coordinates(ring) * OUTLINE_PER_DEGREE).astype(int)
    way = np.diff(at, axis=0)
    kept = np.vstack([at[:1], way[np.any(way != 0, axis=1)]])
    return kept.ravel().tolist() if len(kept) > 3 else []


def write_regions(out: Path) -> int:
    """Outlines for drawing, with every point of the boundaries. Statistics never read them.

    Two neighbours have the same points along their border, and rounding both to the same steps keeps it that way. The client
    relies on this to draw each border as one line."""
    from .insights import _area_km2
    items = []
    for rid, r in A.regions().items():
        rings = [_steps(ring) for part in shapely.get_parts(r["geometry"]) for ring in (part.exterior, *part.interiors)]
        items.append({"id": rid, "name": r["properties"]["name"], "kind": r["properties"]["kind"], "km2": round(_area_km2(r["geometry"])),
                      "bbox": [round(v, 3) for v in r["geometry"].bounds], "rings": [r for r in rings if r]})
    text = json.dumps({"per_degree": OUTLINE_PER_DEGREE, "regions": items}, ensure_ascii=False, separators=(",", ":"))
    (out / "regions.json").write_text(text, encoding="utf-8")
    return len(text)


def write_climate(out: Path, first: date, last: date) -> None:
    """The climate background of every year on record, so that the years can be compared before the API answers."""
    table = {"years": [climate.season_phase(y) for y in range(first.year, last.year + 1)], "latest": climate.latest(),
             "rules": climate.PHASE_RULES, "sources": climate.SOURCES}
    (out / "climate.json").write_text(json.dumps(table, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


FOLDERS = ("months", "daily", "tests", "answers", "history", "counts")


def _fingerprint(out: Path) -> str:
    """Short hash over all pack files. The client adds it to every URL, so the files can be cached for good."""
    h = hashlib.sha256()
    single = [out / n for n in ("pulse.bin", "regions.json", "climate.json", "passes.bin")]
    for path in sorted([*(p for d in FOLDERS for p in out.glob(f"{d}/*.bin")), *(p for p in single if p.exists())]):
        h.update(path.name.encode())
        h.update(path.read_bytes())
    return h.hexdigest()[:12]


def restamp(out: Path) -> str:
    """New version for the URLs after one file was written on its own, such as the overpasses."""
    path = out / "manifest.json"
    manifest = {**json.loads(path.read_text(encoding="utf-8")), "build": _fingerprint(out)}
    path.write_text(json.dumps(manifest, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return manifest["build"]


def build(out: Path, log=lambda _m: None) -> dict:
    inv = Q.inventory()
    if not inv["date_range"]:
        raise ValueError("no data imported")
    first, last = (date.fromisoformat(d) for d in inv["date_range"])
    if out.exists():
        for name in FOLDERS:
            shutil.rmtree(out / name, ignore_errors=True)
    out.mkdir(parents=True, exist_ok=True)
    groups, provinces = _region_index()
    log("detections")
    months = write_months(out, first, last, log)
    log("daily totals and fused values")
    region_ids = [g for g, _ in groups] + [p for p, _ in provinces]
    daily = write_daily(out, first, last, region_ids, log)
    log("tests of the harmonized scale")
    write_tests(out, first, last, region_ids, log)
    write_pair(out)
    log("answers for the pages")
    write_answers(out, first, last, region_ids, log)
    pulse = write_pulse(out, first, last)
    regions_bytes = write_regions(out)
    write_climate(out, first, last)
    manifest = {
        "format": FORMAT_VERSION, "build": _fingerprint(out), "app_version": APP_VERSION, "dataset_revision": get_revision(), "start": first.isoformat(),
        "end": last.isoformat(), "detections": sum(x["n"] for x in months), "box": list(BOX),
        "steps_per_degree": [LON_PER_DEG, LAT_PER_DEG], "platforms": PLATFORMS,
        "columns": [[n, t.strip("<"), d] for n, t, d in DETECTION_COLUMNS], "frp": {"min": FRP_MIN, "max": FRP_MAX},
        "groups": [g for g, _ in groups], "provinces": [p for p, _ in provinces], "months": months, "daily": daily,
        "pulse": pulse, "regions_bytes": regions_bytes,
        "records": {p: [a.isoformat(), b.isoformat()] for p, (a, b) in fusion.platform_records().items()},
        "filters": Q.Filters(start=first, end=last).model_dump(mode="json", exclude={"start", "end", "grid"}),
        "notes": ["Daily totals and fused values use the default filters and come from the same code as the API.",
                  "Detections are complete (all confidence classes and types); the client applies the filters.",
                  "Positions are stored in steps of about 85 m x 33 m that keep every grid cell; FRP in 4.6 % steps."]}
    (out / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return manifest
