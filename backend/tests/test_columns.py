"""Counting from the in-memory columns gives the answers of the SQL in `sql_reference.py`, on random records with the awkward cases in."""
import random
import subprocess
import sys
from datetime import date, timedelta
from pathlib import Path

import numpy as np
import pytest

import sql_reference as R
from conftest import MODIS_HDR, VIIRS_HDR, do_import, modis_row, viirs_row, write_csv
from pyrosync import aoi as A
from pyrosync import columns as C
from pyrosync import fusion, harmonize as H, insights as I
from pyrosync import query as Q
from pyrosync.db import cursor

FIRST, LAST = date(2021, 12, 20), date(2024, 3, 10)
SQUARE = {"type": "Polygon", "coordinates": [[[110.0, -3.0], [112.0, -3.0], [112.0, -1.0], [110.0, -1.0], [110.0, -3.0]]]}


def _rows(seed: int, n: int):
    """Fires clustered in a few places and passes, so that events, matches and shared cells really occur; points sit on cell borders too."""
    rnd = random.Random(seed)
    centres = [(110.0, -3.0), (111.05, -2.0), (112.0, -1.0), (113.5, 0.0), (104.4, -3.1)]
    modis, viirs = [], []
    for _ in range(n):
        day = (FIRST + timedelta(days=rnd.choice([rnd.randrange((LAST - FIRST).days + 1), rnd.randrange(40), 600 + rnd.randrange(25)]))).isoformat()
        x, y = rnd.choice(centres)
        x, y = x + round(rnd.choice([0, 0.1, 0.05, rnd.uniform(-0.6, 0.6)]), 5), y + round(rnd.choice([0, 0.1, 0.05, rnd.uniform(-0.6, 0.6)]), 5)
        frp = rnd.choice(["", "0.0", f"{rnd.uniform(0.3, 90):.2f}", f"{rnd.uniform(1, 9):.1f}"])
        typ, light = rnd.choice(["0", "0", "0", "1", "2", "3", ""]), rnd.choice(["D", "N"])
        minute = 340 + rnd.randrange(0, 70)
        clock = f"{minute // 60}{minute % 60:02d}"
        if rnd.random() < 0.45:
            modis.append(modis_row(lat=round(y, 5), lon=round(x, 5), date=day, time=clock, sat=rnd.choice(["Terra", "Aqua", "Aqua"]),
                                   conf=str(rnd.choice([0, 12, 29, 30, 31, 60, 80, 100])), frp=frp, dn=light, typ=typ))
        else:
            viirs.append(viirs_row(lat=round(y, 5), lon=round(x, 5), date=day, time=clock, sat=rnd.choice(["N", "N", "N20", "N21"]),
                                   conf=rnd.choice(["l", "n", "n", "h"]), frp=frp, dn=light, typ=typ))
    return modis, viirs


@pytest.fixture()
def world(env):
    modis, viirs = _rows(7, 2600)
    a = write_csv(env / "in" / "modis_2021-12-20_2024-03-10_archive.csv", MODIS_HDR, modis)
    b = write_csv(env / "in" / "viirs_2021-12-20_2024-03-10_archive.csv", VIIRS_HDR, viirs)
    do_import([a, b])
    with cursor() as cur:  # records replaced by a later version, and an id that no longer exists
        cur.execute("UPDATE observations SET superseded = TRUE WHERE rid % 37 = 0")
        cur.execute("DELETE FROM observations WHERE rid = 5")
    C.clear()
    A.regions.cache_clear()
    return A.register_custom(SQUARE, "Square")["id"]


def _filters(area="none", **kw):
    return Q.Filters(**{"start": FIRST, "end": LAST, "aoi": area, **kw})


CASES = [{}, {"modis_min_conf": 60, "viirs_conf": ["high"]}, {"types": ["0"], "daynight": ["N"]}, {"types": ["1", "2", "unknown"], "viirs_conf": []},
         {"platforms": ["Aqua", "SNPP"], "grid": 0.25}, {"platforms": []}, {"modis_min_conf": 0, "viirs_conf": ["low", "nominal", "high"], "types": Q.TYPE_VALUES},
         {"start": date(2023, 2, 1), "end": date(2023, 9, 30), "grid": 0.05}, {"daynight": []}, {"types": []}]


@pytest.mark.parametrize("case", range(len(CASES)))
def test_the_same_records_pass(world, case):
    for area in ("none", world, "circle:-2,111,40", "region:kalimantan"):
        f = _filters(area, **CASES[case])
        assert C.record_ids(C.select(f)).tolist() == R.rids(f)
        assert C.record_ids(C.select(f, quality=False)).tolist() == R.rids(f, apply_quality=False)
        assert C.record_ids(C.select(f, date(2023, 8, 12), date(2023, 8, 30))).tolist() == R.rids(f, date(2023, 8, 12), date(2023, 8, 30))


@pytest.mark.parametrize("case", [0, 1, 4, 7])
def test_daily_series(world, case):
    for area in ("none", world):
        f = _filters(area, **CASES[case])
        want, raw, plat = R.daily(f), R.per_day(f, "series", apply_quality=False), R.per_day(f, "platform")
        got, lean = Q.daily(f), Q.daily_counts(f)
        for i, text in enumerate(got["dates"]):
            d = date.fromisoformat(text)
            for s in f.series:
                o, w = got["series"][s], want.get((d, s))
                assert (o["detections"][i], o["cells"][i], o["day"][i], o["night"][i]) == ((w[0], w[1], w[6], w[7]) if w else (0, 0, 0, 0))
                assert o["frp_n"][i] == (w[8] if w else 0)
                assert o["unfiltered"][i] == raw.get((d, s), 0)
                for key, k in (("frp_sum", 2), ("frp_mean", 3), ("frp_max", 4), ("frp_median", 5)):
                    assert o[key][i] == (pytest.approx(w[k], abs=6e-4) if w and w[k] is not None else None), (key, d, s)
            assert got["series"]["UNION"]["cells"][i] == (want[(d, "UNION")][1] if (d, "UNION") in want else 0)
            for p in f.platforms:
                assert lean["platforms"][p][i] == plat.get((d, p), 0)
            if "MODIS" in f.series:
                assert (got["series"]["MODIS"]["terra"][i], got["series"]["MODIS"]["aqua"][i]) == (plat.get((d, "Terra"), 0), plat.get((d, "Aqua"), 0))


def test_months_years_and_weeks(world):
    from pyrosync import analysis as AN
    f = _filters(world)
    months, years = R.distinct_cells(f, ["year(acq_date)", "month(acq_date)"]), R.distinct_cells(f, ["year(acq_date)"])
    h = Q.history(f)
    for m in h["months"]:
        for s, v in m["series"].items():
            w = months.get((m["year"], m["month"], s))
            assert v["distinct_cells"] == (w[1] if w else 0)
            if s != "UNION":
                assert v["detections"] == (w[0] if w else 0)
                assert v["frp_sum"] == pytest.approx((w[2] or 0) if w else 0, abs=6e-3)
                assert v["frp_max"] == (w[3] if w else None)
    for y in h["years"]:
        for s, v in y["series"].items():
            assert v["distinct_cells"] == (years[(y["year"], s)][1] if (y["year"], s) in years else 0)
    weeks = R.distinct_cells(f, ["isoyear(acq_date)", "week(acq_date)"])
    for s in ("MODIS", "VIIRS_SNPP", "UNION"):
        for w in AN.iso_weeks(f, s, "cells")["weeks"]:
            assert w["distinct_cells"] == (weeks.get((w["iso_year"], w["iso_week"], s)) or (0, 0))[1]


def test_cells_of_a_map_window(world):
    for area, bbox in (("none", None), (world, None), ("none", (110.0, -3.0, 111.05, -1.9))):
        f = _filters(area)
        day = FIRST + timedelta(days=620)
        got = Q.frame_cells(f, day, 30, bbox)
        want = R.cells(f, day - timedelta(days=29), day, bbox)
        assert want and got["cells_total"] == len(want) == len(got["cells"]) == got["union"]["cells"]
        for c in got["cells"]:
            n, fmax, fsum, days, a, b = want[(c["ci"], c["cj"])]
            assert sum(c["by_series"].values()) == n and c["days"] == days and (c["first"], c["last"]) == (a.isoformat(), b.isoformat())
            assert c["frp_max"] == fmax and c["frp_sum"] == (pytest.approx(fsum, abs=6e-3) if fsum is not None else None)
        order = [(-sum(c["by_series"].values()), c["ci"], c["cj"]) for c in got["cells"]]
        assert order == sorted(order)
        assert len(Q.frame_cells(f, day, 30, bbox, limit=2)["cells"]) == 2


def test_source_records_come_in_time_order(world):
    f = _filters(world)
    a, b = FIRST + timedelta(days=598), FIRST + timedelta(days=628)
    want = R.rids(f, a, b)
    first, rest = Q.points(f, a, b, limit=20), Q.points(f, a, b, limit=5000, offset=20)
    recs = first["records"] + rest["records"]
    assert first["total"] == len(want) > 20 and first["truncated"] and not rest["truncated"]
    assert sorted(r["rid"] for r in recs) == want
    clock = [(r["acq_date"], r["acq_hhmm"], r["rid"]) for r in recs]
    assert clock == sorted(clock)


def test_fires_that_return_and_unusual_cells(world):
    f = _filters(world, grid=0.25, start=date(2024, 2, 10), end=date(2024, 3, 9))
    h = I._history_filters(f, "MODIS")
    want = R.cell_years(h)
    got = I.recurrence(f, "MODIS")
    years = set(got["eligible_years"])
    assert years and got["cells"]
    cells = {}
    for (ci, cj, y), n in want.items():
        if y in years:
            have = cells.setdefault((ci, cj), [set(), 0])
            have[0].add(y)
            have[1] += n
    assert {(c["ci"], c["cj"]): [c["fire_years"], c["detections"]] for c in got["cells"]} == {k: [len(v[0]), v[1]] for k, v in cells.items()}


def test_harmonized_cells_and_regions_count_the_same_records(world):
    f = _filters("none")
    a, b = FIRST + timedelta(days=600), FIRST + timedelta(days=624)
    got = fusion.cell_counts(f, a, b, 100000)
    want = R.cell_platform_days(f, a, b, 100000)
    have = {(int(x), int(y), C.date_of(int(d)), Q.ALL_PLATFORMS[int(p)]): int(n) for x, y, d, p, n in zip(*got)}
    assert have == want and len(want) > 20


@pytest.mark.parametrize("cfg", [{}, {"modis_platforms": ["Aqua", "Terra"], "unit_grid": 0.25, "tolerance_min": 12, "metric": "frp_sum"},
                                 {"unit_grid": 1.0, "tolerance_min": 5, "evidence_radius_deg": 0.95, "unit_set": "matched_plus_proxy"},
                                 {"viirs_series": "VIIRS_N20", "tolerance_min": 60, "evidence_radius_deg": 2.0}])
def test_satellite_comparison(world, cfg):
    cfg = H.HarmonizeConfig(**cfg)
    for area in ("none", world):
        f = _filters(area)
        want = R.comparison(f, cfg)
        run = H.compare_events(f, cfg)
        assert len(want["events"]) == len(run.sensor) and len(want["pairs"]) == run.candidates > 0
        for i, (eid, sensor, platform, cid, ci, cj, t0, n, frp, missing) in enumerate(want["events"]):
            assert eid == i + 1
            assert ("MV"[run.sensor[i]], Q.ALL_PLATFORMS[run.platform[i]], int(run.ci[i]), int(run.cj[i]), int(run.n[i])) == (sensor, platform, ci, cj, n)
            assert C.moment(int(run.t0[i])) == t0 and run.frp[i] == pytest.approx(frp, abs=1e-6)
        matched = H.greedy_match(want["pairs"])
        assert [(int(m) + 1, int(v) + 1, int(dt) * 60) for m, v, dt in zip(run.m, run.v, run.dt)] == [(m, v, int(dt)) for m, v, dt in matched]
        assert set((np.nonzero(run.near)[0] + 1).tolist()) == want["near"]


def test_columns_follow_the_dataset_revision(world, env):
    f = _filters()
    before = int(C.select(f).sum())
    more = write_csv(env / "in" / "later.csv", MODIS_HDR, [modis_row(lat=-2.0, lon=111.0, date="2024-03-01", time="512", sat="Aqua", conf="90")])
    do_import([more])
    assert int(C.select(f).sum()) == before + 1


def test_an_area_is_tested_point_by_point_only_on_its_border(world):
    geom = A.get_geometry("region:kalimantan")
    rnd = np.random.default_rng(3)
    lon, lat = (rnd.uniform(107, 120, 60000) * 1e5).astype(np.int32), (rnd.uniform(-5, 5, 60000) * 1e5).astype(np.int32)
    import shapely
    assert np.array_equal(C.inside(geom, lon, lat), shapely.intersects_xy(geom, lon / 1e5, lat / 1e5))


def test_two_questions_about_one_fresh_area_at_the_same_moment():
    """Two threads that share one prepared outline end the whole process, so this runs in a process of its own."""
    script = """
import threading
import numpy as np
from pyrosync import aoi as A, columns as C
rnd = np.random.default_rng(1)
for _ in range(3):
    A.regions.cache_clear()
    geom = A.regions()["sumatra"]["geometry"]
    w, s, e, n = geom.bounds
    lon, lat = (rnd.uniform(w, e, 200_000) * 1e5).astype(np.int64), (rnd.uniform(s, n, 200_000) * 1e5).astype(np.int64)
    start, found = threading.Barrier(2), []
    def ask():
        start.wait()
        found.append(int(C.inside(geom, lon, lat).sum()))
    threads = [threading.Thread(target=ask) for _ in range(2)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    assert len(found) == 2 and found[0] == found[1] > 0
"""
    run = subprocess.run([sys.executable, "-c", script], cwd=Path(__file__).parents[1], capture_output=True, text=True, timeout=120)
    assert run.returncode == 0, run.stderr[-2000:]


def test_one_odd_record_does_not_stop_the_counting(world, env):
    f = _filters()
    before = int(C.select(f).sum())
    odd = write_csv(env / "in" / "odd.csv", MODIS_HDR, [
        modis_row(lat=-2.0, lon=111.0, date="2024-03-01", time="512", sat="Aqua", conf="90", frp="300000"),
        modis_row(lat=-2.0, lon=111.0, date="1969-09-17", time="512", sat="Aqua", conf="90"),
        modis_row(lat=-2.0, lon=111.0, date="2150-09-17", time="512", sat="Aqua", conf="90")])
    do_import([odd])
    assert int(C.select(f).sum()) == before + 1  # the detection counts, its impossible power is unknown, the other two days do not exist
    assert C.Picked(C.select(f)).frp.min() == C.FRP_MISSING
    assert Q.daily(f)


def test_an_import_during_a_question_leaves_no_old_area_behind(world, env, monkeypatch):
    f = _filters("region:kalimantan")
    old = C.columns()
    more = write_csv(env / "in" / "meanwhile.csv", MODIS_HDR, [modis_row(lat=-2.0, lon=113.0, date="2024-03-01", time="512", sat="Aqua", conf="90")])
    do_import([more])
    C.columns()  # another question has already loaded the new records
    with monkeypatch.context() as m:
        m.setattr(C, "columns", lambda: old)  # the question began before the import was finished
        C.members("region:kalimantan")
    fresh = C.members("region:kalimantan")
    assert len(fresh) == C.columns().size and fresh[-1]
    assert int(C.select(f).sum()) > 0
