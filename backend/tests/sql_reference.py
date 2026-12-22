"""The counting rules written as SQL: the reference that the in-memory columns are tested against.

Until UI 2.0 the application asked the database these questions itself. The statements were moved here unchanged when counting moved
to `pyrosync.columns`, so that "the same answer as before" stays something a test can check.
"""
from __future__ import annotations

from datetime import timedelta

from pyrosync import aoi as A
from pyrosync.db import cursor
from pyrosync.query import GRID_R


def cell_sql(grid: float, alias: str = "o") -> tuple[str, str, str]:
    r = GRID_R[grid]
    ncols = 36_000_000 // r
    nrows = 18_000_000 // r
    ci = f"least(({alias}.lon_e5::BIGINT + 18000000) // {r}, {ncols - 1})"
    cj = f"least(({alias}.lat_e5::BIGINT + 9000000) // {r}, {nrows - 1})"
    return ci, cj, f"(({cj}) * {ncols} + ({ci}))"


def filtered_sql(f, start=None, end=None, *, apply_quality=True, extra_where="", extra_params=None):
    """SQL for filtered observations (alias o). AOI filtering happens BEFORE any aggregation."""
    params, joins = [], ""
    if f.aoi and f.aoi != "none":
        A.ensure_members(f.aoi)
        joins = " JOIN aoi_members m ON m.rid = o.rid AND m.aoi_id = ?"
        params.append(f.aoi)
    where = ["NOT o.superseded", "o.acq_date BETWEEN ? AND ?"]
    params += [start or f.start, end or f.end]
    if not f.platforms:
        where.append("FALSE")
    else:
        where.append("o.platform IN (" + ",".join("?" * len(f.platforms)) + ")")
        params += f.platforms
    if apply_quality:
        where.append("(o.instrument <> 'MODIS' OR o.conf_num >= ?)")
        params.append(f.modis_min_conf)
        if f.viirs_conf:
            where.append("(o.instrument <> 'VIIRS' OR o.conf_cat IN (" + ",".join("?" * len(f.viirs_conf)) + "))")
            params += list(f.viirs_conf)
        else:
            where.append("o.instrument <> 'VIIRS'")
        codes = [int(t) for t in f.types if t != "unknown"]
        tparts = []
        if codes:
            tparts.append("o.type_code IN (" + ",".join("?" * len(codes)) + ")")
            params += codes
        if "unknown" in f.types:
            tparts.append("(o.type_code IS NULL OR o.type_code NOT IN (0,1,2,3))")
        where.append("(" + (" OR ".join(tparts) if tparts else "FALSE") + ")")
        where.append("(o.daynight IS NULL OR o.daynight IN (" + ",".join("?" * len(f.daynight)) + "))" if f.daynight else "FALSE")
        params += list(f.daynight)
    if extra_where:
        where.append(extra_where)
        params += extra_params or []
    return f"SELECT o.* FROM observations o{joins} WHERE " + " AND ".join(where), params


def rows(sql, params):
    with cursor() as cur:
        return cur.execute(sql, params).fetchall()


def rids(f, start=None, end=None, **kw):
    sql, params = filtered_sql(f, start, end, **kw)
    return [r[0] for r in rows(f"SELECT rid FROM ({sql}) o ORDER BY rid", params)]


def daily(f):
    """(date, series) -> count, cells, FRP sum, mean, max, median, day, night, FRP count; series 'UNION' has the cells of all sensors."""
    sql, params = filtered_sql(f)
    _, _, cell = cell_sql(f.grid)
    got = rows(f"""WITH g AS (SELECT acq_date, series, {cell} AS cid, frp, daynight FROM ({sql}) o)
        SELECT acq_date, series, count(*), count(DISTINCT cid), sum(frp), avg(frp), max(frp), median(frp),
               count(*) FILTER (WHERE daynight = 'D'), count(*) FILTER (WHERE daynight = 'N'), count(frp) FROM g GROUP BY ALL
        UNION ALL SELECT acq_date, 'UNION', count(*), count(DISTINCT cid), NULL, NULL, NULL, NULL, NULL, NULL, NULL FROM g GROUP BY ALL""", params)
    return {(r[0], r[1]): r[2:] for r in got}


def per_day(f, by, **kw):
    sql, params = filtered_sql(f, **kw)
    return {(r[0], r[1]): r[2] for r in rows(f"SELECT acq_date, {by}, count(*) FROM ({sql}) o GROUP BY ALL", params)}


def distinct_cells(f, period):
    """(period..., series) -> count, distinct cells, FRP sum, FRP max; `period` is a list of SQL expressions."""
    sql, params = filtered_sql(f)
    _, _, cell = cell_sql(f.grid)
    cols = ", ".join(f"{p} AS p{i}" for i, p in enumerate(period))
    names = ", ".join(f"p{i}" for i in range(len(period)))
    got = rows(f"""WITH g AS (SELECT {cols}, series, {cell} cid, frp FROM ({sql}) o)
        SELECT {names}, series, count(*), count(DISTINCT cid), sum(frp), max(frp) FROM g GROUP BY ALL
        UNION ALL SELECT {names}, 'UNION', count(*), count(DISTINCT cid), sum(frp), max(frp) FROM g GROUP BY ALL""", params)
    k = len(period) + 1
    return {tuple(r[:k]): r[k:] for r in got}


def cell_years(f):
    """(ci, cj, year) -> count"""
    sql, params = filtered_sql(f)
    ci, cj, _ = cell_sql(f.grid)
    return {tuple(r[:3]): r[3] for r in rows(f"SELECT {ci}, {cj}, year(acq_date), count(*) FROM ({sql}) o GROUP BY ALL", params)}


def cells(f, start, end, bbox=None):
    """(ci, cj) -> count, FRP max, FRP sum, days, first day, last day"""
    ew, ep = ("o.lon BETWEEN ? AND ? AND o.lat BETWEEN ? AND ?", [bbox[0], bbox[2], bbox[1], bbox[3]]) if bbox else ("", [])
    sql, params = filtered_sql(f, start, end, extra_where=ew, extra_params=ep)
    ci, cj, _ = cell_sql(f.grid)
    got = rows(f"""SELECT {ci}, {cj}, count(*), max(frp), sum(frp), count(DISTINCT acq_date), min(acq_date), max(acq_date)
        FROM ({sql}) o GROUP BY 1, 2""", params)
    return {tuple(r[:2]): r[2:] for r in got}


def cell_platform_days(f, start, end, step_e5):
    """(column, row, date, platform) -> count for square cells of `step_e5` hundred-thousandths of a degree"""
    sql, params = filtered_sql(f, start, end)
    got = rows(f"""SELECT (o.lon_e5::BIGINT + 18000000) // {step_e5}, (o.lat_e5::BIGINT + 9000000) // {step_e5}, acq_date, platform, count(*)
        FROM ({sql}) o GROUP BY ALL""", params)
    return {tuple(r[:4]): r[4] for r in got}


# ------------------------------------------------------------------ satellite comparison: events, candidate pairs, nearby evidence
def comparison(f, cfg, gap_min=20):
    """Events (numbered), candidate pairs in matching order and the numbers of the events with evidence, all as SQL states them."""
    from pyrosync import harmonize as H
    plats = list(cfg.modis_platforms) + [H.VIIRS_SERIES_PLATFORM[cfg.viirs_series]]
    g, r = cfg.unit_grid, int(round(cfg.unit_grid * 100000))
    ncols, nrows = 36_000_000 // r, 18_000_000 // r
    ci, cj = f"least((o.lon_e5::BIGINT + 18000000) // {r}, {ncols - 1})", f"least((o.lat_e5::BIGINT + 9000000) // {r}, {nrows - 1})"
    sql, params = filtered_sql(f.model_copy(update={"platforms": plats}))
    tol, rad, w = cfg.tolerance_min, cfg.evidence_radius_deg, cfg.tolerance_min * 60
    with cursor() as cur:
        cur.execute(f"""CREATE OR REPLACE TEMP TABLE evn AS WITH p AS (
                SELECT CASE WHEN o.instrument = 'MODIS' THEN 'M' ELSE 'V' END AS sensor, o.platform, {ci} AS ci, {cj} AS cj,
                       o.rid, o.acq_ts, coalesce(o.frp, 0) AS frp, o.frp IS NULL AS frp_missing FROM ({sql}) o),
            q AS (SELECT *, CASE WHEN lag(acq_ts) OVER w IS NULL OR acq_ts - lag(acq_ts) OVER w > INTERVAL {gap_min} MINUTE THEN 1 ELSE 0 END AS newev
                  FROM p WINDOW w AS (PARTITION BY sensor, platform, ci, cj ORDER BY acq_ts, rid)),
            r AS (SELECT *, sum(newev) OVER (PARTITION BY sensor, platform, ci, cj ORDER BY acq_ts, rid ROWS UNBOUNDED PRECEDING) AS evn FROM q),
            e AS (SELECT sensor, platform, ci, cj, ci + cj * {ncols} AS cid, evn, min(acq_ts) AS t0, count(*) AS n, sum(frp) AS frp_sum,
                         count(*) FILTER (WHERE frp_missing) AS frp_missing_n, -180 + (ci + 0.5) * {g} AS clon, -90 + (cj + 0.5) * {g} AS clat
                  FROM r GROUP BY sensor, platform, ci, cj, evn)
            SELECT row_number() OVER (ORDER BY sensor, t0, cid, platform) AS id, * FROM e""", params)
        pairs = cur.execute(f"""SELECT m.id, v.id, abs(epoch(v.t0) - epoch(m.t0)) AS dt FROM evn m JOIN evn v
              ON m.cid = v.cid AND m.sensor = 'M' AND v.sensor = 'V'
             AND v.t0 BETWEEN m.t0 - INTERVAL {tol} MINUTE AND m.t0 + INTERVAL {tol} MINUTE
            ORDER BY dt, m.t0, v.t0, m.cid, m.id, v.id""").fetchall()
        cur.execute(f"""CREATE OR REPLACE TEMP TABLE pp AS SELECT CASE WHEN instrument = 'MODIS' THEN 'M' ELSE 'V' END AS sensor, acq_ts AS t,
                floor(lat * 2) / 2 + 0.25 AS la, floor(lon * 2) / 2 + 0.25 AS lo FROM observations
            WHERE NOT superseded AND platform IN ({",".join("?" * len(plats))}) AND acq_date BETWEEN ? AND ? GROUP BY ALL""",
                    plats + [f.start - timedelta(days=1), f.end + timedelta(days=1)])
        near = cur.execute(f"""SELECT DISTINCT e.id FROM evn e JOIN pp p ON p.sensor = CASE WHEN e.sensor = 'M' THEN 'V' ELSE 'M' END
            WHERE abs(epoch(p.t) - epoch(e.t0)) <= {w} AND abs(p.la - e.clat) <= {rad + 0.25} AND abs(p.lo - e.clon) <= {rad + 0.25}""").fetchall()
        events = cur.execute("SELECT id, sensor, platform, cid, ci, cj, t0, n, frp_sum, frp_missing_n FROM evn ORDER BY id").fetchall()
        cur.execute("DROP TABLE evn; DROP TABLE pp")
    return {"events": events, "pairs": pairs, "near": {r[0] for r in near}}
