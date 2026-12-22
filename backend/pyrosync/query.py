"""Shared filter model and the single query layer behind maps, charts, tables and exports."""
from __future__ import annotations

from datetime import date, timedelta
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

import numpy as np

from . import aoi as A
from . import cache
from . import columns as C
from . import normalize as N
from .config import PROCESSING_VERSION
from .db import cursor, get_revision

GRID_R = {0.25: 25000, 0.1: 10000, 0.05: 5000, 0.01: 1000}  # cell size in 1e-5 degree units (0.25° added in 1.5 for zoomed-out maps)
TYPE_VALUES = ["0", "1", "2", "3", "unknown"]
ALL_PLATFORMS = ["Terra", "Aqua", "N20", "N21", "SNPP"]

GRID_DOC = {
    "crs": "WGS84 geographic longitude/latitude (EPSG:4326)",
    "origin": "(-180°, -90°): column 0 starts at longitude -180, row 0 starts at latitude -90",
    "cell_index": "col = floor((lon_e5 + 18,000,000) / R), row = floor((lat_e5 + 9,000,000) / R), "
                  "where lon_e5/lat_e5 are coordinates quantized to integer 1e-5 degrees and R = cell size × 100,000",
    "boundary": "Cells are half-open [west, east) × [south, north); a point exactly on a shared edge belongs to the cell to its east/north. "
                "Longitude 180 and latitude 90 are assigned to the last column/row.",
    "equal_area": False,
    "note": "Degree cells are not equal-area: a 0.1° cell is about 11.1 km tall everywhere but its width shrinks with cos(latitude).",
}
DAY_DOC = "Daily bins use UTC calendar days: observations with acquisition timestamps in [D 00:00 UTC, D+1 00:00 UTC)."


FIRST_DAY, LAST_DAY = date(2000, 1, 1), date(2100, 12, 31)  # the archive starts in November 2000; a table of days for the year 9999 would fill the memory


def check_day(day: date) -> date:
    if not FIRST_DAY <= day <= LAST_DAY:
        raise ValueError(f"dates must lie between {FIRST_DAY.year} and {LAST_DAY.year}")
    return day


def check_year(year: int) -> int:
    if not FIRST_DAY.year <= year <= LAST_DAY.year:
        raise ValueError(f"years must lie between {FIRST_DAY.year} and {LAST_DAY.year}")
    return year


class Filters(BaseModel):
    start: date
    end: date
    platforms: list[str] = Field(default_factory=lambda: list(ALL_PLATFORMS))
    modis_min_conf: int = Field(30, ge=0, le=100)
    viirs_conf: list[Literal["low", "nominal", "high"]] = Field(default_factory=lambda: ["nominal", "high"])
    types: list[str] = Field(default_factory=lambda: ["0", "unknown"])  # 1.3: NRT rows have no type column; see METHODOLOGY §17
    daynight: list[Literal["D", "N"]] = Field(default_factory=lambda: ["D", "N"])
    aoi: str = "none"
    grid: float = 0.1

    @field_validator("platforms")
    @classmethod
    def _plats(cls, v: list[str]) -> list[str]:
        bad = [p for p in v if p not in ALL_PLATFORMS]
        if bad:
            raise ValueError(f"unknown platforms {bad}; expected {ALL_PLATFORMS}")
        return sorted(set(v), key=ALL_PLATFORMS.index)

    @field_validator("types")
    @classmethod
    def _types(cls, v: list[str]) -> list[str]:
        bad = [t for t in v if t not in TYPE_VALUES]
        if bad:
            raise ValueError(f"unknown type filter values {bad}; expected {TYPE_VALUES}")
        return sorted(set(v), key=TYPE_VALUES.index)

    @field_validator("grid")
    @classmethod
    def _grid(cls, v: float) -> float:
        for g in GRID_R:
            if abs(v - g) < 1e-9:
                return g
        raise ValueError("grid must be one of 0.25, 0.1, 0.05, 0.01")

    @model_validator(mode="after")
    def _range(self) -> "Filters":
        if self.end < self.start:
            raise ValueError("end date is before start date")
        if (self.end - self.start).days > 366 * 40:
            raise ValueError("date range too long")
        check_day(self.start)
        check_day(self.end)
        return self

    def key(self) -> dict:
        return self.model_dump(mode="json")

    @property
    def series(self) -> list[str]:
        out = []
        for s in N.SERIES:
            if any(N.PLATFORM_SERIES[p] == s for p in self.platforms):
                out.append(s)
        return out


def filter_disclosure(f: Filters) -> dict:
    type_names = {"0": "presumed vegetation fire", "1": "active volcano", "2": "other static land source", "3": "offshore", "unknown": "unknown/missing type"}
    excluded = [type_names[t] for t in TYPE_VALUES if t not in f.types]
    return {
        "aoi": A.describe(f.aoi)["name"],
        "range_utc": f"{f.start.isoformat()} 00:00 – {f.end.isoformat()} 23:59 UTC (inclusive days)",
        "platforms": [N.PLATFORM_LABEL[p] for p in f.platforms],
        "modis_quality": f"MODIS confidence ≥ {f.modis_min_conf} (numeric 0–100)",
        "viirs_quality": "VIIRS confidence in {" + ", ".join(f.viirs_conf) + "} (categorical)" if f.viirs_conf else "all VIIRS excluded",
        "types_included": [type_names[t] for t in f.types],
        "types_excluded": excluded,
        "daynight": f.daynight,
        "grid": f"{f.grid}° WGS84 cells",
        "note": "Quality filters are a project filter choice; they do not make MODIS and VIIRS detection performance equivalent.",
    }


def envelope(f: Filters, metric_definition: str | dict, warnings: list[str] | None = None, **extra) -> dict:
    return {"dataset_revision": get_revision(), "processing_version": PROCESSING_VERSION, "effective_filters": f.key(),
            "filter_disclosure": filter_disclosure(f), "metric_definition": metric_definition,
            "warnings": (warnings or []) + standing_warnings(f), **extra}


def standing_warnings(f: Filters) -> list[str]:
    w = []
    if any(p in f.platforms for p in ("N20", "N21", "SNPP")) and "0" in f.types:
        with cursor() as cur:
            old = cur.execute("SELECT count(*) FROM observations WHERE instrument = 'VIIRS' AND version IN ('1','2','1.0','2.0','2.0NRT','1.0NRT','2NRT') LIMIT 1").fetchone()[0]
        if old:
            w.append("VIIRS 375 m collection versions 1–2 contain a documented type-attribution issue (some 'other static land source' "
                     "detections labeled type 0, corrected in version 3). Static industrial sources may remain in the vegetation-fire class.")
    return w


# ------------------------------------------------------------------ inventory & coverage
def inventory() -> dict:
    with cursor() as cur:
        rev = get_revision(cur)

        def compute():
            q = cur.execute("""SELECT series, platform, source_product, stream, version, instrument, count(*) n,
                    count(*) FILTER (WHERE superseded) superseded_n, min(acq_date), max(acq_date)
                FROM observations GROUP BY ALL ORDER BY ALL""").fetchall()
            rng = cur.execute("""SELECT min(d), max(d) FROM (SELECT min(acq_date) d FROM observations UNION ALL SELECT max(acq_date) FROM observations
                UNION ALL SELECT min(start_date) FROM import_intervals UNION ALL SELECT max(end_date) FROM import_intervals)""").fetchone()
            ext = cur.execute("SELECT min(lon), min(lat), max(lon), max(lat), count(*), count(*) FILTER (WHERE superseded) FROM observations").fetchone()
            types = cur.execute("SELECT instrument, type_code, count(*) FROM observations GROUP BY ALL ORDER BY ALL").fetchall()
            conf = cur.execute("SELECT instrument, conf_cat, count(*) FROM observations GROUP BY ALL ORDER BY ALL").fetchall()
            ivs = cur.execute("SELECT series, origin, count(*), min(start_date), max(end_date) FROM import_intervals GROUP BY ALL ORDER BY ALL").fetchall()
            batches = cur.execute("SELECT count(*) FROM import_batches").fetchone()[0]
            return {
                "dataset_revision": rev, "processing_version": PROCESSING_VERSION,
                "observations_total": ext[4], "observations_superseded": ext[5],
                "date_range": [rng[0].isoformat(), rng[1].isoformat()] if rng[0] else None,
                "extent": {"west": ext[0], "south": ext[1], "east": ext[2], "north": ext[3]} if ext[4] else None,
                "products": [{"series": r[0], "series_label": N.SERIES_LABEL[r[0]], "platform": r[1], "platform_label": N.PLATFORM_LABEL[r[1]],
                              "source_product": r[2], "stream": r[3], "version": r[4], "instrument": r[5], "rows": r[6], "superseded": r[7],
                              "first_date": r[8].isoformat(), "last_date": r[9].isoformat()} for r in q],
                "type_counts": [{"instrument": r[0], "type_code": r[1], "label": N.TYPE_LABEL.get(r[1], "unknown") if r[1] is not None else "missing", "rows": r[2]} for r in types],
                "confidence_counts": [{"instrument": r[0], "category": r[1], "rows": r[2]} for r in conf],
                "intervals": [{"series": r[0], "origin": r[1], "count": r[2], "first": r[3].isoformat(), "last": r[4].isoformat()} for r in ivs],
                "available_platforms": sorted({r[1] for r in q}, key=ALL_PLATFORMS.index),
                "available_series": sorted({r[0] for r in q}, key=N.SERIES.index),
                "import_batches": batches,
                "grid": GRID_DOC, "day_definition": DAY_DOC,
            }
        return cache.get_or_compute(cache.make_key("inventory", rev, {}), compute)


def coverage_context(f: Filters) -> dict:
    """Interval evidence per series used to classify days without detections."""
    inv = inventory()
    with cursor() as cur:
        ivs = cur.execute("SELECT series, start_date, end_date, origin, west, south, east, north FROM import_intervals").fetchall()
        present = cur.execute("SELECT DISTINCT series FROM observations UNION SELECT DISTINCT series FROM import_intervals").fetchall()
    gaps = _global_gap_days()
    aoi_bbox = A.describe(f.aoi).get("bbox")
    by_series: dict[str, list] = {}
    for s, a, b, origin, w, so, e, n in ivs:
        if w is not None and aoi_bbox is not None:
            if not (w <= aoi_bbox[0] and so <= aoi_bbox[1] and e >= aoi_bbox[2] and n >= aoi_bbox[3]):
                continue  # request extent known and does not contain the AOI
        by_series.setdefault(s, []).append((a, b, origin, w is not None))
    rng = inv["date_range"]
    return {"intervals": by_series, "present": {r[0] for r in present}, "gaps": gaps,
            "range": (date.fromisoformat(rng[0]), date.fromisoformat(rng[1])) if rng else None}


GAP_MIN_MEDIAN_ROWS = 20


def _global_gap_days() -> dict[str, set]:
    """Days on which a series has NO records anywhere in the import although its typical day has many.

    "Typical" = median rows/day over the days declared by the same import batch (zeros included).

    Such whole-extent zeros are far more likely to be acquisition/processing gaps than an absence of
    fire, so they are classified as unknown coverage instead of 'zero reported'.
    """
    rev = get_revision()

    def compute():
        with cursor() as cur:
            # A spatial subset (the online demo) cannot see "no records anywhere"; its builder stores the gap days
            # computed on the full database, which are used instead (added in v1.1, absent in normal databases).
            ov = cur.execute("SELECT value FROM dataset_meta WHERE key = 'gap_days'").fetchone()
            if ov:
                import json
                return {s_: {date.fromisoformat(d) for d in ds} for s_, ds in json.loads(ov[0]).items()}
            rows = cur.execute("SELECT series, acq_date, count(*) FROM observations WHERE NOT superseded GROUP BY ALL").fetchall()
            ivs = cur.execute("SELECT DISTINCT batch_id, series, start_date, end_date FROM import_intervals").fetchall()
        per: dict[str, dict] = {}
        for s_, d, n in rows:
            per.setdefault(s_, {})[d] = n
        # Group declared days by the import batch that declared them: the "typical day" is judged
        # within the same delivery (a large regional download vs. a small AOI request), not globally.
        groups: dict[tuple, set] = {}
        for b, s_, a, e in ivs:
            g = groups.setdefault((b, s_), set())
            d = a
            while d <= e:
                g.add(d)
                d += timedelta(days=1)
        out: dict[str, set] = {}
        for (_b, s_), days in groups.items():
            counts = per.get(s_, {})
            vals = sorted(counts.get(d, 0) for d in days)
            if not vals or vals[len(vals) // 2] < GAP_MIN_MEDIAN_ROWS:
                continue
            for d in days:
                if d not in counts:
                    out.setdefault(s_, set()).add(d)
        return out
    return cache.get_or_compute(cache.make_key("gapdays", rev, {}), compute)


def day_status(ctx: dict, series: str, d: date, has_detections: bool) -> tuple[str, str | None]:
    if ctx["range"] is None or d < ctx["range"][0] or d > ctx["range"][1]:
        return "outside_range", None
    if series not in ctx["present"]:
        return "sensor_unavailable", None
    if has_detections:
        return "detections", None
    if d in ctx.get("gaps", {}).get(series, set()):
        return "unknown", "no records anywhere in the import for this sensor on this day (possible acquisition/processing gap)"
    origins = [o for (a, b, o, _bb) in ctx["intervals"].get(series, []) if a <= d <= b]
    if origins:
        return "zero_reported", sorted(set(origins))[0]
    return "unknown", None


STATUS_DOC = {
    "detections": "One or more detections pass the current filters.",
    "zero_reported": "No detections passed the filters, and the day lies inside an imported request/download interval for this sensor. "
                     "This means no records were returned or retained — not that every location was observed under clear conditions.",
    "unknown": "No detections, and either no import interval establishes that this day was requested for this sensor, or the sensor has no records "
               "anywhere in the import that day although it normally has many (a likely data gap). Treated as unknown, not zero.",
    "sensor_unavailable": "This sensor/platform is not present in the imported data.",
    "outside_range": "Outside the imported date range.",
}


# ------------------------------------------------------------------ daily series
def daily(f: Filters) -> dict:
    rev = get_revision()
    return cache.get_or_compute(cache.make_key("daily", rev, f.key()), lambda: _daily(f))


def _or_none(values: np.ndarray, digits: int | None = None) -> list[float | None]:
    """A column of numbers as JSON has it: None where no record states a value."""
    out = values.tolist()
    return [None if v != v else (v if digits is None else round(v, digits)) for v in out]


def _daily(f: Filters) -> dict:
    ndays, first = (f.end - f.start).days + 1, C.day_number(f.start)
    dates = [f.start + timedelta(days=i) for i in range(ndays)]
    kinds = len(N.SERIES)
    p = C.Picked(C.select(f))
    day = p.day - first
    group = day * kinds + p.series
    light = np.bincount(group * 4 + p.light, minlength=ndays * kinds * 4).reshape(ndays, kinds, 4)
    plat = np.bincount(day * len(C.PLATFORMS) + p.platform, minlength=ndays * len(C.PLATFORMS)).reshape(ndays, -1)
    cells, union = C.distinct_cells(day, p, GRID_R[f.grid], ndays)
    power = {k: v.reshape(ndays, kinds) for k, v in C.power_by_group(group, p.frp, ndays * kinds).items()}
    every = C.Picked(C.select(f, quality=False))
    unfiltered = np.bincount((every.day - first) * kinds + every.series, minlength=ndays * kinds).reshape(ndays, kinds)
    out: dict[str, dict] = {}
    for s in f.series:
        k = N.SERIES.index(s)
        out[s] = {"detections": light[:, k].sum(axis=1).tolist(), "cells": cells[:, k].tolist(), "day": light[:, k, 0].tolist(), "night": light[:, k, 1].tolist(),
                  "frp_sum": _or_none(power["sum"][:, k], 3), "frp_mean": _or_none(power["mean"][:, k], 3), "frp_max": _or_none(power["max"][:, k]),
                  "frp_median": _or_none(power["median"][:, k]), "unfiltered": unfiltered[:, k].tolist(),
                  "status": [None] * ndays, "status_origin": [None] * ndays, "frp_n": power["n"][:, k].tolist()}
        if s == "MODIS":
            out[s] |= {"terra": plat[:, C.PLATFORMS.index("Terra")].tolist(), "aqua": plat[:, C.PLATFORMS.index("Aqua")].tolist()}
    series_keys = f.series + (["UNION"] if f.series else [])
    if f.series:
        # The union is defined only for occupied cells; raw MODIS + VIIRS counts and FRP are never combined.
        out["UNION"] = {k: [None] * ndays for k in ("detections", "day", "night", "frp_sum", "frp_mean", "frp_max", "frp_median", "unfiltered",
                                                    "status", "status_origin", "frp_n")} | {"cells": union.tolist()}
    ctx = coverage_context(f)
    for s in f.series:
        for i, d in enumerate(dates):
            st, origin = day_status(ctx, s, d, out[s]["detections"][i] > 0)
            out[s]["status"][i] = st
            out[s]["status_origin"][i] = origin
    if f.series:
        u = out["UNION"]
        for i in range(ndays):
            sts = [out[s]["status"][i] for s in f.series]
            if u["cells"][i] > 0:
                u["status"][i] = "detections"
            elif all(x == "outside_range" for x in sts):
                u["status"][i] = "outside_range"
            elif all(x in ("zero_reported", "sensor_unavailable") for x in sts) and any(x == "zero_reported" for x in sts):
                u["status"][i] = "zero_reported"
            else:
                u["status"][i] = "unknown"
    return envelope(f, METRICS, dates=[d.isoformat() for d in dates], series=out,
                    series_labels={s: N.SERIES_LABEL[s] for s in series_keys}, status_doc=STATUS_DOC, grid_doc=GRID_DOC)



def daily_counts(f: Filters) -> dict:
    """Lean per-platform daily detection counts with the per-series day status of `daily` (same filters, same status
    rules), without cells, FRP or medians. Used by the 1.5 fusion over the whole record, where the full `daily` query
    would need far more memory (the read-only demo has only a small temp space)."""
    rev = get_revision()
    return cache.get_or_compute(cache.make_key("daily_counts", rev, f.key()), lambda: _daily_counts(f))


def _daily_counts(f: Filters) -> dict:
    ndays, first = (f.end - f.start).days + 1, C.day_number(f.start)
    dates = [f.start + timedelta(days=i) for i in range(ndays)]
    p = C.Picked(C.select(f))
    n = np.bincount((p.day - first) * len(C.PLATFORMS) + p.platform, minlength=ndays * len(C.PLATFORMS)).reshape(ndays, -1)
    plat = {name: n[:, C.PLATFORMS.index(name)].tolist() for name in f.platforms}
    ctx = coverage_context(f)
    status = {}
    for s in f.series:
        tot = [sum(plat[p][i] for p in f.platforms if N.PLATFORM_SERIES[p] == s) for i in range(ndays)]
        status[s] = [day_status(ctx, s, d, tot[i] > 0)[0] for i, d in enumerate(dates)]
    return {"dates": dates, "platforms": plat, "status": status}

METRICS = {
    "detections": "Raw detection count: number of FIRMS active-fire records passing the filters (per sensor/platform). "
                  "A detection is not a separate fire event and not burned area.",
    "cells": "Occupied cells: number of distinct grid cells containing ≥1 detection on that UTC day, per sensor. "
             "Not burned area; cells are not equal-area.",
    "union_cells": "Cells with detections from any selected sensor: distinct cells occupied by at least one selected sensor that day. "
                   "A cell detected by both MODIS and VIIRS counts once. Its sensitivity changes when sensors are added or removed.",
    "frp_sum": "Sum of FRP (MW) over the day's detections. Repeated observations of the same fire add up, so this is a descriptive "
               "sum of per-pixel radiative power, not total energy or simultaneous regional fire power.",
    "frp_mean": "Mean FRP (MW) per detection.",
    "frp_max": "Maximum single-detection FRP (MW).",
}


# ------------------------------------------------------------------ frame (map)
def frame_window(day: date, mode: int) -> tuple[date, date]:
    if mode not in (1, 7, 30):
        raise ValueError("frame mode must be 1, 7 or 30 days")
    return day - timedelta(days=mode - 1), day


def frame_cells(f: Filters, day: date, mode: int, bbox: tuple[float, float, float, float] | None, limit: int = 30000) -> dict:
    key = cache.make_key("frame", get_revision(), {**f.key(), "day": day, "mode": mode, "bbox": bbox, "limit": limit})
    return cache.get_or_compute(key, lambda: _frame_cells(f, day, mode, bbox, limit))


def _frame_cells(f: Filters, day: date, mode: int, bbox, limit: int) -> dict:
    a, b = frame_window(day, mode)
    series, kinds, ncols = f.series, len(N.SERIES), 36_000_000 // GRID_R[f.grid]
    p = C.Picked(C.in_box(C.select(f, a, b), bbox))
    ids, of = np.unique(p.cell(GRID_R[f.grid]), return_inverse=True)
    total = len(ids)
    by = np.bincount(of * kinds + p.series, minlength=total * kinds).reshape(total, kinds)
    since = p.day - C.day_number(a)
    burned = np.zeros((total, mode), bool)
    burned[of, since] = True
    power = C.power_by_group(of, p.frp, total)
    rows, cols = np.divmod(ids, ncols)
    order = np.lexsort((rows, cols, -by.sum(axis=1)))[:limit]
    pick = [N.SERIES.index(s) for s in series]
    cells = []
    for k, ci, cj, counts, top, total_frp, days, first, last in zip(
            order.tolist(), cols[order].tolist(), rows[order].tolist(), by[order][:, pick].tolist(), _or_none(power["max"][order]), _or_none(power["sum"][order], 2),
            burned[order].sum(axis=1).tolist(), burned[order].argmax(axis=1).tolist(), (mode - 1 - burned[order][:, ::-1].argmax(axis=1)).tolist()):
        # Per-sensor counts only: raw MODIS and VIIRS detections are never added together.
        cells.append({"ci": ci, "cj": cj, "by_series": dict(zip(series, counts)), "sensors_detecting": sum(1 for v in counts if v),
                      "frp_max": top, "frp_sum": total_frp, "days": days,
                      "first": (a + timedelta(days=first)).isoformat(), "last": (a + timedelta(days=last)).isoformat()})
    each = C.power_by_group(p.series, p.frp, kinds)
    light = np.bincount(p.series * 4 + p.light, minlength=kinds * 4).reshape(kinds, 4)
    fs, fx = _or_none(each["sum"], 2), _or_none(each["max"])
    summary = {s: {"detections": int(by[:, k].sum()), "cells": int(np.count_nonzero(by[:, k])), "frp_sum": fs[k], "frp_max": fx[k],
                   "day": int(light[k, 0]), "night": int(light[k, 1])} for s, k in zip(series, pick)}
    return envelope(f, {"cells": "Cells occupied during the frame window. Cell counts in the window are distinct cells over the whole window, "
                                 "not sums of daily counts.", **METRICS},
                    frame={"date": day.isoformat(), "mode_days": mode, "start": a.isoformat(), "end": b.isoformat(),
                           "label": f"{a.isoformat()} 00:00 – {b.isoformat()} 23:59 UTC" if mode > 1 else f"{b.isoformat()} 00:00–24:00 UTC",
                           "utc_interval": [f"{a.isoformat()}T00:00:00Z", f"{(b + timedelta(days=1)).isoformat()}T00:00:00Z"]},
                    grid_size=f.grid, cells=cells, cells_total=total, truncated=total > len(cells), viewport=bbox,
                    summary=summary, union={"cells": total, "definition": METRICS["union_cells"]})


POINT_FIELDS = ["rid", "acq_date", "acq_hhmm", "lat", "lon", "instrument", "platform", "series", "source_product", "stream", "version",
                "conf_raw", "conf_cat", "frp", "daynight", "type_code", "scan", "track", "modis_brightness", "modis_bright_t31",
                "viirs_bright_ti4", "viirs_bright_ti5", "source_file", "source_row", "batch_id"]


def records(ids: np.ndarray, fields: list[str], at_once: int = 50_000):
    """The rows of these record ids. `ids` come in time order; each part is fetched and sorted by itself, so memory stays small."""
    c = C.columns()
    picked = ", ".join(f"o.{x}" for x in fields)
    with cursor() as cur:
        for k in range(0, len(ids), at_once):
            part = ids[k:k + at_once]
            days = c.day[part - c.first]
            yield from cur.execute(f"""SELECT {picked} FROM observations o WHERE o.acq_date BETWEEN ? AND ? AND o.rid IN (SELECT unnest(?::BIGINT[]))
                ORDER BY o.acq_ts, o.rid""", [C.date_of(days.min()), C.date_of(days.max()), part.tolist()]).fetchall()


def points(f: Filters, start: date, end: date, bbox=None, limit: int = 5000, offset: int = 0, include_filtered_out: bool = False) -> dict:
    ids = C.in_time_order(C.in_box(C.select(f, start, end, quality=not include_filtered_out), bbox))
    total = len(ids)
    rows = records(ids[offset:offset + limit], POINT_FIELDS)
    recs = []
    for r in rows:
        d = dict(zip(POINT_FIELDS, r))
        d["acq_date"] = d["acq_date"].isoformat()
        d["acq_time_utc"] = f"{d['acq_hhmm'][:2]}:{d['acq_hhmm'][2:]} UTC"
        d["type_label"] = N.TYPE_LABEL.get(d["type_code"], "unknown") if d["type_code"] is not None else "missing"
        recs.append(d)
    return envelope(f, "Individual FIRMS detection records (pixel centres). Nominal pixel sizes (~1 km MODIS, ~375 m VIIRS at nadir) are not fire sizes.",
                    window={"start": start.isoformat(), "end": end.isoformat()}, total=total, offset=offset, limit=limit,
                    returned=len(recs), truncated=total > offset + len(recs), records=recs,
                    quality_filters_applied=not include_filtered_out)


# ------------------------------------------------------------------ history
def history(f: Filters) -> dict:
    return cache.get_or_compute(cache.make_key("history", get_revision(), f.key()), lambda: _history(f))


def _per_period(f: Filters, period_of_day: np.ndarray) -> tuple[np.ndarray, dict[str, np.ndarray], np.ndarray, dict[str, np.ndarray]]:
    """Counts, radiative power and distinct cells per (period, series) and the distinct cells per period; one period number per day of the range."""
    p, kinds = C.Picked(C.select(f)), len(N.SERIES)
    periods = int(period_of_day.max()) + 1
    at = period_of_day[p.day - C.day_number(f.start)]
    group = at * kinds + p.series
    cells, union = C.distinct_cells(at, p, GRID_R[f.grid], periods)
    n = np.bincount(group, minlength=periods * kinds).reshape(periods, kinds)
    return n, {k: v.reshape(periods, kinds) for k, v in C.power_by_group(group, p.frp, periods * kinds).items()}, cells, union


def _history(f: Filters) -> dict:
    days = [f.start + timedelta(days=i) for i in range((f.end - f.start).days + 1)]
    month_of = np.array([(d.year - f.start.year) * 12 + d.month - f.start.month for d in days])
    year_of = np.array([d.year - f.start.year for d in days])
    n, power, cells, union = _per_period(f, month_of)
    _, _, ycells, yunion = _per_period(f, year_of)
    rows, yrows = [], []
    for k in range(len(n)):
        y, m = divmod(f.start.year * 12 + f.start.month - 1 + k, 12)
        for s in f.series:
            j = N.SERIES.index(s)
            if n[k, j]:
                fs, fx = float(power["sum"][k, j]), float(power["max"][k, j])
                rows.append((y, m + 1, s, int(n[k, j]), int(cells[k, j]), None if fs != fs else fs, None if fx != fx else fx))
        if union[k]:
            rows.append((y, m + 1, "UNION", 0, int(union[k]), None, None))
    for k in range(len(yunion)):
        yrows += [(f.start.year + k, s, int(ycells[k, N.SERIES.index(s)])) for s in f.series] + [(f.start.year + k, "UNION", int(yunion[k]))]
    d = daily(f)
    dates = [date.fromisoformat(x) for x in d["dates"]]
    series_keys = list(d["series"].keys())
    months: dict[tuple[int, int], dict] = {}
    for i, dt in enumerate(dates):
        mk = (dt.year, dt.month)
        m = months.setdefault(mk, {"days_in_range": 0, "series": {s: {"detections": 0, "sum_daily_cells": 0, "distinct_cells": 0, "frp_sum": 0.0,
                                                                        "frp_max": None, "days_detections": 0, "days_zero": 0, "days_unknown": 0}
                                                                    for s in series_keys}})
        m["days_in_range"] += 1
        for s in series_keys:
            ss = d["series"][s]
            ms = m["series"][s]
            ms["sum_daily_cells"] += ss["cells"][i]
            st = ss["status"][i]
            if st == "detections":
                ms["days_detections"] += 1
            elif st == "zero_reported":
                ms["days_zero"] += 1
            elif st in ("unknown", "sensor_unavailable"):
                ms["days_unknown"] += 1
    for y, mth, s, n, c, fs, fx in rows:
        if (y, mth) in months and s in months[(y, mth)]["series"]:
            ms = months[(y, mth)]["series"][s]
            ms.update({"detections": n, "distinct_cells": c, "frp_sum": round(fs or 0, 2), "frp_max": fx})
    month_list = []
    for (y, mth), v in sorted(months.items()):
        full_days = (date(y + (mth == 12), mth % 12 + 1, 1) - date(y, mth, 1)).days
        month_list.append({"year": y, "month": mth, "label": f"{y}-{mth:02d}", "days_in_range": v["days_in_range"], "days_in_month": full_days,
                           "partial": v["days_in_range"] < full_days, "series": v["series"]})
    years: dict[int, dict] = {}
    for m in month_list:
        yv = years.setdefault(m["year"], {"days_in_range": 0, "series": {s: {"detections": 0, "sum_daily_cells": 0, "distinct_cells": 0, "frp_sum": 0.0,
                                                                            "days_detections": 0, "days_zero": 0, "days_unknown": 0} for s in series_keys}})
        yv["days_in_range"] += m["days_in_range"]
        for s in series_keys:
            for k in ("detections", "sum_daily_cells", "frp_sum", "days_detections", "days_zero", "days_unknown"):
                yv["series"][s][k] += m["series"][s][k]
    for y, s, c in yrows:
        if y in years and s in years[y]["series"]:
            years[y]["series"][s]["distinct_cells"] = c
    year_list = []
    for y, v in sorted(years.items()):
        ndays = 366 if (y % 4 == 0 and (y % 100 != 0 or y % 400 == 0)) else 365
        for s in series_keys:
            v["series"][s]["frp_sum"] = round(v["series"][s]["frp_sum"], 2)
        year_list.append({"year": y, "days_in_range": v["days_in_range"], "days_in_year": ndays, "partial": v["days_in_range"] < ndays,
                          "series": v["series"]})
    for block in month_list + year_list:
        u = block["series"].get("UNION")
        if u:
            for k in ("detections", "frp_sum", "frp_max"):
                u[k] = None
    return envelope(f, {"sum_daily_cells": "Sum over days of daily occupied-cell counts (a cell burning on 10 days counts 10 times).",
                        "distinct_cells": "Distinct cells with ≥1 detection at any time in the period (each cell counted once).",
                        **METRICS},
                    months=month_list, years=year_list, series_labels=d["series_labels"],
                    notes=["Two imported years are not enough to infer a sustained seasonal shift or trend.",
                           "Partial months/years are flagged; compare matched dates when coverage differs."])
