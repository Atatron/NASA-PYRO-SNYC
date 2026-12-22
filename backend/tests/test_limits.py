"""What one visitor may ask of a public copy: every question has an upper limit on its work, and nothing that one visitor sends stays
for the next one."""
from __future__ import annotations

import asyncio
import json
import time

import httpx
import numpy as np
import pytest
import shapely
from fastapi.testclient import TestClient

from conftest import MODIS_HDR, do_import, modis_row, write_csv
from pyrosync import aoi as A
from pyrosync import columns as C
from pyrosync import exports, firms, gibs
from pyrosync.config import get_settings


@pytest.fixture()
def client(env):
    write_csv(env / "in" / "MODIS_SP" / "SYNTHETIC_TEST_FIXTURE_modis.csv", MODIS_HDR, [modis_row(date=f"2023-09-{d:02d}", sat="Aqua") for d in range(1, 29)])
    do_import([env / "in"])
    from pyrosync.api import app
    return TestClient(app, raise_server_exceptions=False)


MONTH = "start=2023-09-01&end=2023-09-30&aoi=region:indonesia"


# ---------------------------------------------------------------- dates and years
@pytest.mark.parametrize("path", [
    "/api/insights/regime?start=9999-12-01&end=9999-12-31&aoi=region:indonesia",
    "/api/daily?start=0001-01-01&end=0001-01-31",
    "/api/history?start=1999-12-31&end=2000-01-31",
    f"/api/compare?{MONTH}&series=MODIS&year=9999&reference_year=2020",
    f"/api/compare?{MONTH}&series=MODIS&year=2020&reference_year=0",
    *(f"{p}?{MONTH}&date={d}&mode=30" for p in ("/api/frame", "/api/fusion/map", "/api/harmonization/map", "/api/export/grid.geojson") for d in ("9999-12-31", "0001-01-01")),
    f"/api/observations?{MONTH}&window_start=0001-01-01&window_end=0001-01-02",
    f"/api/export/observations.zip?{MONTH}&window_start=9999-12-30&window_end=9999-12-31",
])
def test_dates_far_from_the_archive_are_refused_at_once(client, path):
    began = time.perf_counter()
    r = client.get(path)
    assert r.status_code == 422 and time.perf_counter() - began < 1
    assert "2000" in r.text and "2100" in r.text


@pytest.mark.parametrize("days", [-1, 0, 61, 50_000])
def test_the_season_window_of_the_baseline_has_a_limit(client, days):
    assert client.get(f"/api/baseline?{MONTH}&series=MODIS&window_days={days}").status_code == 422


# ---------------------------------------------------------------- areas that visitors send
def comb(teeth: int, across: bool = False) -> dict:
    """An outline with many long edges side by side."""
    pts = [(110.0, -3.0)]
    for k in range(teeth):
        x = 110 + 4 * k / teeth
        pts += [(x, 1.0), (x + 2 / teeth, 1.0), (x + 2 / teeth, -2.9), (x + 4 / teeth, -2.9)]
    pts += [(114.0, -3.0), (110.0, -3.0)]
    ring = [[(y + 1) + 112, (x - 110) - 2.5] for x, y in pts] if across else [list(p) for p in pts]
    return {"type": "Polygon", "coordinates": [ring]}


def collection(*shapes: dict) -> dict:
    return {"type": "FeatureCollection", "features": [{"type": "Feature", "properties": {}, "geometry": g} for g in shapes]}


def star(points: int) -> dict:
    """Triangles that all meet in one corner."""
    turn = lambda k: [round(115 + 3 * np.cos(k), 9), round(3 * np.sin(k), 9)]
    return collection(*({"type": "Polygon", "coordinates": [[[115, 0], turn(k * 2 * np.pi / points), turn((k + 0.5) * 2 * np.pi / points), [115, 0]]]} for k in range(points)))


@pytest.mark.parametrize("area", [collection(comb(400), comb(400, across=True)), star(5000)], ids=["crossing", "meeting"])
def test_outlines_that_meet_at_very_many_places_are_refused_before_they_are_joined(env, area):
    began = time.perf_counter()
    with pytest.raises(A.AOIError, match="cross"):
        A.register_custom(area)
    assert time.perf_counter() - began < 2


def test_neighbouring_outlines_in_one_file_are_joined(env):
    """Two detailed districts with a common border of 60,000 points, and one apart from them."""
    y = np.linspace(-3, -1, 60_000)
    border = np.column_stack([112 + 0.05 * np.sin(y * 40), y]).tolist()
    west = {"type": "Polygon", "coordinates": [[[111, -1], [111, -3], *border, [111, -1]]]}
    east = {"type": "Polygon", "coordinates": [[*border, [113, -1], [113, -3], border[0]]]}
    apart = {"type": "Polygon", "coordinates": [[[120, -5], [121, -5], [121, -4], [120, -5]]]}
    info = A.register_custom(collection(west, east, apart))
    assert A.get_geometry(info["id"]).area == pytest.approx(2 * 2 + 0.5, abs=1e-6)


def test_the_number_of_corners_is_checked_before_any_work(env, monkeypatch):
    monkeypatch.setattr(A, "MAX_VERTICES", 100)
    monkeypatch.setattr(A.shapely, "union_all", lambda *_: pytest.fail("joined before the check"))
    with pytest.raises(A.AOIError, match="100"):
        A.parse_geojson(collection(comb(40), comb(40)))


def test_an_outline_that_would_take_minutes_for_all_records_is_refused(monkeypatch):
    rng = np.random.default_rng(1)
    lon, lat = rng.integers(11_000_000, 11_400_000, 200_000), rng.integers(-300_000, 100_000, 200_000)
    geom = shapely.geometry.shape(comb(500))
    assert C.inside(geom, lon, lat).sum() > 50_000  # few enough records: answered
    monkeypatch.setattr(C, "EDGE_TESTS", 150_000_000)  # enough for the squares, too little for the points
    monkeypatch.setattr(C.shapely, "intersects_xy", lambda *_: pytest.fail("tested point by point"))
    with pytest.raises(A.AOIError, match="too detailed"):
        C.inside(geom, lon, lat)
    monkeypatch.setattr(C, "EDGE_TESTS", 50_000_000)
    monkeypatch.setattr(C.shapely, "contains_properly", lambda *_: pytest.fail("tested square by square"))
    with pytest.raises(A.AOIError, match="too detailed"):
        C.inside(geom, lon, lat)


def test_the_work_for_an_outline_is_the_number_of_edges_at_the_height_of_each_point():
    two = shapely.multipolygons([shapely.box(0, 0, 1, 1), shapely.box(2, 0.5, 3, 2)])  # an upright edge on both sides of each box
    assert [C.edge_tests(two, np.array([y])) for y in (0.25, 0.75, 1.5, 5)] == [2, 4, 2, 0]


def test_the_largest_region_stays_far_below_that_limit():
    """Indonesia is the most detailed area that everybody uses. About one in seven records of the archive lies in a square at its border."""
    geom = A.regions()["indonesia"]["geometry"]
    work = C.edge_tests(geom, np.linspace(*geom.bounds[1::2], 1000)) / 1000 * 11e6 / 7
    assert 10_000_000 < work < C.EDGE_TESTS / 2


def test_a_public_copy_keeps_no_names_and_little_space_for_areas(env):
    get_settings().readonly = True
    first = A.register_custom(comb(3), "Rumah saya")
    assert first["name"] == A.OWN_AREA and "Rumah" not in (get_settings().aoi_dir / f"{first['id'][7:]}.geojson").read_text(encoding="utf-8")
    A.OWN_AREAS_BYTES, before = 6_000, A.OWN_AREAS_BYTES
    try:
        ids = [A.register_custom(comb(n))["id"] for n in range(4, 24)]
    finally:
        A.OWN_AREAS_BYTES = before
    files = list(get_settings().aoi_dir.glob("*.geojson"))
    assert sum(f.stat().st_size for f in files) <= 6_000
    assert A.get_geometry(ids[-1]).area > 0  # the newest one is there
    with pytest.raises(A.AOIError, match="not registered"):
        A.get_geometry(first["id"])


def test_a_local_copy_keeps_names_and_files(env):
    assert A.register_custom(comb(3), "Rumah saya")["name"] == "Rumah saya"


def test_an_outline_in_web_mercator_needs_no_extra_library(env, monkeypatch):
    monkeypatch.setitem(__import__("sys").modules, "pyproj", None)
    half = 20037508.342789244
    square = {"type": "Polygon", "coordinates": [[[half / 2, 0], [half * 0.75, 0], [half * 0.75, half / 4], [half / 2, half / 4], [half / 2, 0]]],
              "crs": {"type": "name", "properties": {"name": "EPSG:3857"}}}
    g, notes = A.parse_geojson(square)
    assert g.bounds == pytest.approx((90, 0, 135, 40.97989806962013), abs=1e-9) and "3857" in notes[0]


# ---------------------------------------------------------------- squares
@pytest.mark.parametrize("path", ["insights/recurrence", "insights/anomaly_cells", "export/insights.zip", "export/hotspots.kml"])
def test_results_per_square_need_squares_of_a_tenth_of_a_degree(client, path):
    """Over the whole record there are millions of smaller ones."""
    r = client.get(f"/api/{path}?{MONTH}&series=MODIS&grid=0.05")
    assert r.status_code == 422 and "0.1°" in r.json()["detail"]
    assert client.get(f"/api/{path}?{MONTH}&series=MODIS&grid=0.1").status_code == 200


def test_a_public_copy_writes_no_file_with_endless_squares(client, monkeypatch):
    ask = f"/api/export/grid.geojson?{MONTH}&date=2023-09-28&mode=30&grid=0.01"
    monkeypatch.setattr(exports, "PUBLIC_CELLS", 0)
    assert client.get(ask).status_code == 200
    get_settings().readonly = True
    r = client.get(ask)
    assert r.status_code == 422 and "larger squares" in r.json()["detail"]


# ---------------------------------------------------------------- what a public copy takes in
def test_a_public_copy_turns_files_away_before_reading_them(client):
    get_settings().readonly = True

    async def unread():
        pytest.fail("read the body")

    def answer(path):
        said = []

        async def send(msg):
            said.append(msg)
        scope = {"type": "http", "method": "POST", "path": path, "raw_path": path.encode(), "query_string": b"", "headers": [(b"content-type", b"multipart/form-data; boundary=x")]}
        asyncio.run(client.app(scope, unread, send))
        return said[0]["status"], said[1]["body"].decode()
    for path in ("/api/uploads", "/api/imports", "/api/firms/jobs"):
        status, text = answer(path)
        assert status == 403 and "read-only" in text, path
    assert answer("/api/aoi")[0] == 413  # no size given
    big = client.post("/api/aoi", content=b"{" + b" " * 5_000_000 + b"}", headers={"content-type": "application/json"})
    assert big.status_code == 413 and "MB" in big.json()["detail"]
    assert client.post("/api/aoi", json={"geojson": comb(3), "name": "x"}).status_code == 200


# ---------------------------------------------------------------- other servers
def test_a_public_copy_does_not_spend_the_key_on_demand(client):
    get_settings().readonly = True
    assert client.get("/api/firms/availability").status_code == 403


def test_a_public_copy_asks_for_the_list_of_pictures_only_when_its_own_is_old(client, monkeypatch):
    asked = []
    monkeypatch.setattr(gibs, "layer_info", lambda force=False: asked.append(force) or {"layers": []})
    client.get("/api/imagery/layers?refresh=true")
    get_settings().readonly = True
    client.get("/api/imagery/layers?refresh=true")
    assert asked == [True, False]


def test_a_key_that_is_cut_in_half_is_still_removed(env):
    key = "abcdef0123456789abcdef0123456789"
    page = "x" * 190 + key + " is not known"  # the first 200 characters end inside the key
    client = httpx.Client(transport=httpx.MockTransport(lambda _: httpx.Response(404, text=page)))
    with pytest.raises(firms.FirmsError) as e:
        firms.fetch_window(client, key, "MODIS_NRT", (95, -11, 141, 6), __import__("datetime").date(2026, 1, 1), 1)
    assert "abcdef" not in str(e.value)


def test_the_file_of_an_area_is_plain_geojson(env):
    a = A.register_custom(comb(3))
    assert json.loads((get_settings().aoi_dir / f"{a['id'][7:]}.geojson").read_text(encoding="utf-8"))["geometry"]["type"] == "Polygon"
