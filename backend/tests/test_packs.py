"""Static record packs (2.0): every detection survives, grid cells do not move, and passes are recovered from footprints."""
import gzip
import json
import struct
from datetime import date

import numpy as np
import pytest

from conftest import MODIS_HDR, VIIRS_HDR, do_import, modis_row, viirs_row, write_csv
from pyrosync import packs, passes


def _day(path, index, columns):
    blob = path.read_bytes()
    assert blob[:4] == b"PYR2"
    nd = blob[4]
    heads = [struct.unpack_from("<II", blob, 5 + d * 8) for d in range(nd)]
    at = 5 + nd * 8 + sum(size for _, size in heads[:index])
    n, size = heads[index]
    raw = gzip.decompress(blob[at:at + size]) if n else b""
    out, at = {}, 0
    for name, kind, delta in columns:
        if kind == "u1":
            out[name] = np.frombuffer(raw, "u1", n, at)
            at += n
            continue
        lo, hi = np.frombuffer(raw, "u1", n, at), np.frombuffer(raw, "u1", n, at + n)
        col = lo.astype("<u2") | (hi.astype("<u2") << 8)
        out[name] = np.cumsum(col, dtype="u8").astype("<u2") if delta else col
        at += 2 * n
    assert at == len(raw)
    return n, out


def test_quantize_keeps_grid_cells():
    rng = np.random.default_rng(1)
    e5 = rng.integers(9_400_000, 14_200_000, 200_000)
    q = packs.quantize(e5, packs.BOX[0], packs.LON_PER_DEG).astype("i8")
    for hundredths in (1, 5, 10, 25):
        api = (e5 + 18_000_000) // (hundredths * 1000)
        pack = (round((packs.BOX[0] + 180) * 100) + q // (packs.LON_PER_DEG // 100)) // hundredths
        assert np.array_equal(api, pack)


def test_quantize_rejects_points_outside_the_box():
    with pytest.raises(ValueError):
        packs.quantize(np.array([9_300_000]), packs.BOX[0], packs.LON_PER_DEG)


def test_frp_codes_round_trip_within_one_step():
    mw = np.array([0.0, 0.1, 5.9, 113.6, 6647.6])
    code = packs.quantize_frp(mw).astype(float)
    back = np.where(code == 0, 0, packs.FRP_MIN * (packs.FRP_MAX / packs.FRP_MIN) ** ((code - 1) / 254))
    assert back[0] == 0
    assert np.allclose(back[1:], mw[1:], rtol=0.025)


def _granules(orbit, t0, lon0, ascending, starts):
    """Footprint corners of ideal granules, `starts` in minutes from the equator crossing."""
    inc, rows = np.radians(orbit.inclination), []
    half = np.radians(10.0)
    for s in starts:
        corners = []
        for minute, sides in ((s, (1, -1)), (s + 5, (-1, 1))):
            v = 2 * np.pi * minute / orbit.period
            node = np.radians(lon0 - passes.EARTH_ROTATION * minute)
            n = np.array([np.cos(node), np.sin(node), 0])
            m = np.array([-np.sin(node) * np.cos(inc), np.cos(node) * np.cos(inc), np.sin(inc) if ascending else -np.sin(inc)])
            down, ahead = n * np.cos(v) + m * np.sin(v), -n * np.sin(v) + m * np.cos(v)
            for side in sides:
                p = down * np.cos(half) + np.cross(down, ahead) * side * np.sin(half)
                corners += [np.degrees(np.arcsin(p[2])), np.degrees(np.arctan2(p[1], p[0]))]
        rows.append([t0 + s * 60, t0 + (s + 5) * 60, 0, *corners])
    return np.array(rows)


@pytest.mark.parametrize("name, hour, ascending", [("Terra", 3.5, False), ("Aqua", 6.5, True), ("N21", 5.2, True), ("N21", 17.4, False)])
def test_equator_crossing_is_recovered(name, hour, ascending):
    orbit, t0 = passes.ORBITS[name], 1_694_736_000 + hour * 3600
    r = passes.equator_crossings(_granules(orbit, t0, 115.0, ascending, (-7.5, -2.5, 2.5)), orbit)
    assert len(r["t"]) == 1 and r["granules"][0] == 3
    assert bool(r["ascending"][0]) is ascending
    assert abs(r["t"][0] - t0) < 12
    assert abs(r["lon"][0] - 115.0) < 0.15


def test_pass_table_layout():
    p = {"t": np.array([946_684_800.0 + 86400 * 3 + 90, 946_684_800.0 + 86400 * 5]), "lon": np.array([110.0, -170.0]), "ascending": np.array([True, False])}
    empty = {"t": np.zeros(0), "lon": np.zeros(0), "ascending": np.zeros(0, bool)}
    raw = gzip.decompress(passes.encode({k: p if k == "Terra" else empty for k in passes.ORBITS}))
    assert raw[:4] == b"PYP1" and struct.unpack_from("<HI", raw, 4) == (2000, 2)
    assert list(np.frombuffer(raw, "<u4", 2, 10)) == [3, 2]
    assert list(np.frombuffer(raw, "<u2", 2, 18)) == [60, 0]
    assert len(raw) == 6 + 5 * 4 + 2 * 9


def test_build_needs_every_satellite(tmp_path):
    with pytest.raises(FileNotFoundError):
        passes.build(tmp_path, tmp_path / "passes.bin")


def test_build_writes_every_detection(env):
    """SYNTHETIC rows through the real import: counts per day survive and region totals equal the API's daily series."""
    from pyrosync import fusion, query as Q
    modis = [modis_row(lat=-2.5 + 0.01 * k, date=f"2023-09-{d:02d}", time="0600", sat="Aqua", conf=str(20 + 10 * k)) for d in (14, 15) for k in range(5)]
    viirs = [viirs_row(lat=-2.5 + 0.01 * k, date="2023-10-02", time="0545", conf=c) for k, c in enumerate("lnhn")]
    write_csv(env / "in" / "MODIS_SP" / "SYNTHETIC_TEST_FIXTURE_modis.csv", MODIS_HDR, modis)
    write_csv(env / "in" / "VIIRS_NOAA20_SP" / "SYNTHETIC_TEST_FIXTURE_n20.csv", VIIRS_HDR, viirs)
    do_import([env / "in"])
    out = env / "packs"
    manifest = packs.build(out)
    saved = json.loads((out / "manifest.json").read_text(encoding="utf8"))
    assert saved["detections"] == manifest["detections"] == 14
    assert [(m["m"], m["n"]) for m in saved["months"]] == [("2023-09", 10), ("2023-10", 4)]
    n, day = _day(out / "months" / "2023-09.bin", 14, saved["columns"])  # blocks are indexed by day of month
    assert n == 5 and sorted(day["conf"]) == [20, 30, 40, 50, 60]
    assert set(day["minute"]) == {360} and set(day["flags"] & 7) == {1}
    _, viirs_day = _day(out / "months" / "2023-10.bin", 1, saved["columns"])
    assert sorted(viirs_day["conf"]) == [1, 2, 2, 3]
    f = Q.Filters(start=date(2023, 9, 14), end=date(2023, 10, 2), aoi="region:kalimantan")
    raw = gzip.decompress((out / "daily" / "kalimantan.bin").read_bytes())
    counts = np.frombuffer(raw, "<u2", 5 * 19).reshape(5, 19)
    arr = fusion.daily_platform_arrays(f)
    for i, p in enumerate(packs.PLATFORMS):
        assert np.array_equal(counts[i], arr["X"][p])
    assert counts[1, :2].tolist() == [4, 4] and counts[3, -1] == 3  # low confidence stays out of the totals


def test_month_index_starts_at_the_first_of_the_month(env):
    write_csv(env / "in" / "MODIS_SP" / "SYNTHETIC_TEST_FIXTURE_modis.csv", MODIS_HDR, [modis_row(date="2023-09-20"), modis_row(date="2023-09-21")])
    do_import([env / "in"])
    packs.build(env / "packs")
    blob = (env / "packs" / "months" / "2023-09.bin").read_bytes()
    assert blob[4] == 21  # days 1 to 21, so that the client can index by day of month


def test_context_files_and_restamp(env):
    """The climate table and the areas are in the packs, and every file counts towards the version in their URLs."""
    from pyrosync import climate
    write_csv(env / "in" / "MODIS_SP" / "SYNTHETIC_TEST_FIXTURE_modis.csv", MODIS_HDR, [modis_row(date="2023-09-20"), modis_row(date="2023-09-21")])
    do_import([env / "in"])
    out = env / "packs"
    first = packs.build(out)
    table = json.loads((out / "climate.json").read_text(encoding="utf-8"))
    assert [y["year"] for y in table["years"]] == [2023]
    assert table["years"][0] == climate.season_phase(2023)
    assert table["latest"] == climate.latest() and len(table["sources"]) == 2
    regions = {r["id"]: r for r in json.loads((out / "regions.json").read_text(encoding="utf-8"))["regions"]}
    assert 1.7e6 < regions["indonesia"]["km2"] < 2.0e6
    (out / "passes.bin").write_bytes(b"orbits")
    second = packs.restamp(out)
    assert second != first["build"]
    assert json.loads((out / "manifest.json").read_text(encoding="utf-8")) == {**first, "build": second}


def _json(path):
    return json.loads(gzip.decompress(path.read_bytes()))


def test_finished_tests_are_the_answers_of_the_api(env):
    """SYNTHETIC rows of Aqua and S-NPP: the packed test of an area is the report, the daily test and the cells of the API, to six digits."""
    from datetime import timedelta
    from pyrosync import fusion, query as Q
    days = [(date(2019, 1, 1) + timedelta(days=k)).isoformat() for k in range(4 * 365)]  # three years can be estimated from the years before them, the least the rules ask for
    aqua = [modis_row(lat=-2.55 + 0.002 * j, lon=112.05, date=d, time="0600", sat="Aqua") for k, d in enumerate(days) for j in range(1 + k % 3)]
    snpp = [viirs_row(lat=-2.55 + 0.001 * j, lon=112.05, date=d, time="0610", sat="N") for k, d in enumerate(days) for j in range(2 * (1 + k % 3))]
    write_csv(env / "in" / "MODIS_SP" / "SYNTHETIC_TEST_FIXTURE_modis.csv", MODIS_HDR, aqua)
    write_csv(env / "in" / "VIIRS_SNPP_SP" / "SYNTHETIC_TEST_FIXTURE_snpp.csv", VIIRS_HDR, snpp)
    do_import([env / "in"])
    out = env / "packs"
    out.mkdir()
    first, last = date(2019, 1, 1), date.fromisoformat(days[-1])
    packs.write_tests(out, first, last, ["kalimantan"])
    f = Q.Filters(start=first, end=last, aoi="region:kalimantan")
    got, full = _json(out / "tests" / "kalimantan.bin"), fusion.report(f)
    assert got["report"]["coefficients"] == {k: pytest.approx(v, rel=1e-5) for k, v in full["coefficients"].items()}
    assert got["report"]["gate"]["checks"] == json.loads(json.dumps(full["gate"]["checks"]))
    assert "gate" not in got["report"]["validation"] and got["report"]["effective"]["status"] == full["effective"]["status"]
    assert got["left_out"]["aqua"] == fusion.left_out(f)["aqua"] and got["left_out"]["available"]
    assert len(got["regions"]["cells"]) == len(fusion.regional(f, packs.TEST_GRID, packs.TEST_DAYS)["cells"]) == 1

    assert packs.write_pair(out, "kalimantan") == (out / "tests" / "pair.bin").stat().st_size
    pair = _json(out / "tests" / "pair.bin")
    assert pair["run"]["stage2"]["candidate_pairs"] == len(days) and "daily_test" not in pair["run"]["stage3"]
    assert pair["daily"]["quantities"]["detections"]["c"] == pytest.approx(0.5)
    assert pair["errors"]["error_grid_deg"] == 0.5


def test_no_finished_comparison_without_both_satellites(env):
    write_csv(env / "in" / "MODIS_SP" / "SYNTHETIC_TEST_FIXTURE_modis.csv", MODIS_HDR, [modis_row(date="2023-09-20")])
    do_import([env / "in"])
    assert packs.write_pair(env / "packs") is None


def test_the_insights_command_takes_every_series_of_the_page(monkeypatch):
    """The page and the manifest of the package print this command, so the command has to accept what they print."""
    from pyrosync import cli
    for series in ("FUSED", "MODIS", "VIIRS_SNPP"):
        with pytest.raises(SystemExit) as stop:
            cli.main(["insights", "--series", series, "--help"])
        assert stop.value.code == 0
    with pytest.raises(SystemExit) as stop:
        cli.main(["insights", "--series", "SUM"])
    assert stop.value.code == 2
