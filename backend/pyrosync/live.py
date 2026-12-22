"""Now vs. history (added in 1.3): the last days of FIRMS near-real-time (NRT) data for the AOI, scored against history.

NRT rows are fetched with the server-side MAP_KEY, filtered in memory and NEVER written to the database, so the
archive and the read-only demo stay unchanged. NRT data are provisional: FIRMS later replaces them with standard
(SP) processing, and counts can change.
"""
from __future__ import annotations

import csv
import io
import math
import threading
import time
from datetime import date, datetime, timedelta, timezone
from typing import NamedTuple

import httpx
import numpy as np

from . import aoi as A
from . import cache, climate
from . import columns as C
from . import firms
from . import normalize as N
from .config import get_settings
from .insights import ANOMALY_FLOOR, DISCLAIMER, INSIGHTS_VERSION, MIN_YEARS, _finish, _history, _year_table, robust_score
from .query import Filters

NRT_SOURCE = {"MODIS": ("MODIS_NRT", "MODIS"), "VIIRS_SNPP": ("VIIRS_SNPP_NRT", "VIIRS"),
              "VIIRS_N20": ("VIIRS_NOAA20_NRT", "VIIRS"), "VIIRS_N21": ("VIIRS_NOAA21_NRT", "VIIRS")}
NOW_DAYS = 10
MIN_DAYS = 3             # whole days with a record that the window needs before it is compared
WIDER_DEG = 10.0         # how far around the area a day without rows is checked for any sign of the satellite
BLOCK_DEG = 5            # rows are fetched for whole blocks of the map, so that neighbouring areas share an answer
KEEP_SECONDS = 1800
_archive = threading.Lock()  # these requests do not queue with the others, since they mostly wait for FIRMS; their look into the archive does


class Row(NamedTuple):
    lat: float
    lon: float
    day: date
    platform: str
    conf_num: int | None
    conf_cat: str
    daynight: str | None
    type_code: int | None


class Feed(NamedTuple):
    rows: list[Row]
    rejected: int


def _utc_today() -> date:
    return datetime.now(timezone.utc).date()


def _blocks(b: tuple[float, float, float, float]) -> tuple[float, float, float, float]:
    out = lambda v, way: float(way(v / BLOCK_DEG) * BLOCK_DEG)
    return out(b[0], math.floor), out(b[1], math.floor), out(b[2], math.ceil), out(b[3], math.ceil)


def _feed(source: str, instrument: str, bbox, start: date, end: date, client: httpx.Client | None = None) -> Feed:
    """The rows of the blocks around a box. FIRMS is asked once for everybody who wants them within half an hour."""
    if not get_settings().firms_map_key:
        raise firms.FirmsError("No FIRMS MAP_KEY is configured on the server, so near-real-time data cannot be fetched.")
    box = _blocks(bbox)
    key = cache.make_key("nrt", 0, {"source": source, "box": box, "start": start, "end": end, "time": int(time.time() // KEEP_SECONDS)})
    return cache.get_or_compute(key, lambda: _read(source, instrument, box, start, end, client))


def _read(source: str, instrument: str, box, start: date, end: date, client: httpx.Client | None) -> Feed:
    own, client = client is None, client or httpx.Client(follow_redirects=True)
    rows, rejected = [], 0
    try:
        for d, n in firms.split_windows(start, end):
            # one attempt: somebody is waiting for the page, and can ask again
            body = firms.fetch_window(client, get_settings().firms_map_key, source, box, d, n, tries=1, timeout=20)
            for r in csv.DictReader(io.StringIO(body)):
                try:
                    o = N.normalize_row(r, instrument, "NRT")
                except Exception:
                    rejected += 1
                    continue
                rows.append(Row(o.lat, o.lon, o.acq_date, o.platform, o.conf_num, o.conf_cat, o.daynight, o.type_code))
    finally:
        if own:
            client.close()
    return Feed(rows, rejected)


def _days_seen(feed: Feed, plats: set[str]) -> set[date]:
    """Dates on which one of the satellites reported anything at all."""
    return {r.day for r in feed.rows if r.platform in plats}


def _wider(b: tuple[float, float, float, float]) -> tuple[float, float, float, float]:
    w, s, e, n = b
    return max(-180.0, w - WIDER_DEG), max(-90.0, s - WIDER_DEG), min(180.0, e + WIDER_DEG), min(90.0, n + WIDER_DEG)


def _good(r: Row, instrument: str, f: Filters) -> bool:
    if instrument == "MODIS" and (r.conf_num is None or r.conf_num < f.modis_min_conf):
        return False
    if instrument == "VIIRS" and r.conf_cat not in f.viirs_conf:
        return False
    if r.daynight is not None and r.daynight not in f.daynight:
        return False
    return ("unknown" if r.type_code is None else str(r.type_code)) in f.types


def now_vs_history(f: Filters, series: str, days: int = NOW_DAYS, client: httpx.Client | None = None, today: date | None = None) -> dict:
    if series not in NRT_SOURCE:
        raise ValueError("unknown series")
    if not (3 <= days <= 10):
        raise ValueError("days must be 3–10")
    geom = A.get_geometry(f.aoi)
    if geom is None:
        raise ValueError("Choose an area of interest first; the near-real-time view needs an AOI.")
    source, instrument = NRT_SOURCE[series]
    end = today or _utc_today()
    start = end - timedelta(days=days - 1)
    w, s, e, n = geom.bounds
    bbox = firms.validate_bbox((max(-180, w), max(-90, s), min(180, e), min(90, n)))
    feed = _feed(source, instrument, bbox, start, end, client)
    plats = set(p for p in f.platforms if N.PLATFORM_SERIES[p] == series)
    counts = {start + timedelta(days=k): 0 for k in range(days)}
    at = np.rint(np.array([(r.lon, r.lat) for r in feed.rows], float).reshape(-1, 2) * 1e5).astype(np.int64)
    inside = C.inside(geom, at[:, 0], at[:, 1])
    outside, filtered = int(np.count_nonzero(~inside)), 0
    for r, within in zip(feed.rows, inside.tolist()):
        if not within:
            continue
        if not (r.platform in plats and _good(r, instrument, f)):
            filtered += 1
        elif r.day in counts:
            counts[r.day] += 1
    # FIRMS answers an outage and a day without fire with the same empty file. A day counts as zero only when the satellite
    # reported something in the wider surroundings; otherwise there is no record of it.
    seen = _days_seen(feed, plats)
    if any(d not in seen for d in counts):
        seen |= _days_seen(_feed(source, instrument, _wider(bbox), start, end, client), plats)
    reported = [d for d in counts if d in seen]
    whole = [d for d in reported if d < end]        # today's overpasses are not all in yet
    # history for scoring (archive, same AOI/filters/series)
    hf = f.model_copy(update={"end": min(f.end, end)})
    with _archive:
        h, dates, vals = _history(hf, series, "detections")
    years = _year_table(dates, vals)
    elig = sorted(y for y, r in years.items() if r["eligible"])
    by = dict(zip(dates, vals))
    out_days = []
    for d, x in counts.items():
        refs, used = [], 0
        for y in elig:
            if y >= d.year:
                continue
            try:
                anchor = d.replace(year=y)
            except ValueError:
                anchor = date(y, 2, 28)
            win = [by.get(anchor + timedelta(days=k)) for k in range(-15, 16)]
            known = [v for v in win if v is not None]
            if len(known) >= 0.8 * len(win):
                used += 1
                refs.extend(known)
        rec = {"date": d.isoformat(), "nrt_detections": x if d in reported else None, "reference_years": used}
        if d not in reported:
            rec.update(state="no record", z=None, band=None)
        elif d not in whole:
            rec.update(state="incomplete", z=None, band=None)
        elif used >= MIN_YEARS:
            rec.update(_finish(robust_score(x, refs), ANOMALY_FLOOR["day"], x, refs), state="scored")
        else:
            rec.update(state="insufficient history", z=None, band=None)
        out_days.append(rec)
    total = sum(counts[d] for d in reported) if reported else None
    week_refs = []
    for y in elig:
        if y >= end.year:
            continue
        try:
            win = [by.get(d.replace(year=y + d.year - end.year)) for d in whole]
        except ValueError:
            continue
        if win and all(v is not None for v in win):
            week_refs.append({"year": y, "total": float(sum(win))})
    window = None
    if len(week_refs) >= MIN_YEARS and len(whole) >= MIN_DAYS:
        refs = [r["total"] for r in week_refs]
        value = sum(counts[d] for d in whole)
        window = _finish(robust_score(value, refs), ANOMALY_FLOOR["week"], value, refs)
        window["days"] = len(whole)
        window["higher_than_years"] = sum(1 for v in refs if v < total)
        window["n_years"] = len(refs)
        window["sentence"] = (f"{value} NRT detections on {len(whole)} days since {start.isoformat()}, more than in {window['higher_than_years']} "
                              f"of {len(refs)} past years for the same dates (median {np.median(refs):g}).")
    return {"available": True, "series": series, "series_label": N.SERIES_LABEL[series], "source": source, "aoi": A.describe(f.aoi)["name"],
            "window": {"start": start.isoformat(), "end": end.isoformat(), "days": days}, "days": out_days, "total": total, "days_with_record": len(reported),
            "window_score": window, "reference_windows": week_refs, "climate_now": climate.latest(),
            "counts": {"rows_fetched": len(feed.rows) + feed.rejected, "rejected_rows": feed.rejected, "outside_aoi": outside, "filtered_out": filtered},
            "method_version": INSIGHTS_VERSION, "disclaimer": DISCLAIMER,
            "notes": ["Near-real-time (NRT) data are provisional and are replaced by standard data later; counts can change.",
                      "NRT rows are not stored. The history uses the archive with the same AOI, filters and sensor series.",
                      "The FIRMS area files used here may not carry the 'type' column; when it is missing, static sources cannot be "
                      "removed from NRT counts, while the archive history uses the type filter.",
                      "Today is shown but not scored or compared: its overpasses are not all processed yet.",
                      "A day on which the satellite reported nothing in the wider surroundings either has no record. It is not a zero."]}
