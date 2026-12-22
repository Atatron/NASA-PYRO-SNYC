"""A fatal DuckDB error (for example a full /tmp on the serverless demo) must not poison every later request."""
from __future__ import annotations

import asyncio
import json

import duckdb
from starlette.requests import Request

from pyrosync import api, db


def _request(path: str = "/api/daily") -> Request:
    return Request({"type": "http", "method": "GET", "path": path, "headers": [], "query_string": b"", "server": ("test", 80), "scheme": "http"})


def test_is_fatal_classifies_errors():
    assert db.is_fatal(duckdb.FatalException("FATAL Error: Failed: database has been invalidated because of a previous fatal error."))
    assert db.is_fatal(duckdb.IOException('IO Error: Could not write file "/tmp/x.tmp": No space left on device'))
    assert not db.is_fatal(duckdb.OutOfMemoryException("Out of Memory Error: failed to offload data block"))
    assert not db.is_fatal(ValueError("bad input"))


def test_recover_after_fatal_reopens_a_working_connection(env):
    with db.cursor() as cur:
        assert cur.execute("SELECT 1").fetchone() == (1,)
    spill = db.get_settings().db_path.parent / "duckdb_tmp"
    spill.mkdir(parents=True, exist_ok=True)
    (spill / "leftover.tmp").write_bytes(b"x" * 1024)

    db.recover_after_fatal()

    assert not spill.exists()
    with db.cursor() as cur:  # reopened on demand
        assert cur.execute("SELECT 41 + 1").fetchone() == (42,)


def test_recover_with_reseed_removes_the_database_copy(env):
    db.get_conn()
    path = db.get_settings().db_path
    assert path.exists()

    db.recover_after_fatal(reseed=True)

    assert not path.exists()


def test_api_answers_503_and_resets_after_a_fatal_error(env):
    first = db.get_conn()
    response = asyncio.run(api._server_err(_request(), duckdb.FatalException("FATAL Error: Failed: database has been invalidated")))

    assert response.status_code == 503
    assert response.headers["retry-after"] == "5"
    assert "ref" in json.loads(response.body)
    assert db.get_conn() is not first  # a fresh connection, not the invalidated one


def test_api_still_answers_500_for_ordinary_errors(env):
    first = db.get_conn()
    response = asyncio.run(api._server_err(_request(), RuntimeError("boom")))

    assert response.status_code == 500
    assert db.get_conn() is first


def _broken(query: str = "SELECT 1"):
    """The error of a request whose query met a fatal error, as `db.cursor` hands it on."""
    try:
        with db.cursor() as cur:
            cur.execute(query)
            raise duckdb.FatalException("FATAL Error: Failed: database has been invalidated")
    except duckdb.FatalException as e:
        return e


def test_requests_that_failed_together_reset_the_database_once(env):
    errors = [_broken(), _broken()]
    asyncio.run(api._server_err(_request(), errors[0]))
    fresh = db.get_conn()
    with db.cursor() as running:
        late = asyncio.run(api._server_err(_request(), errors[1]))

        assert late.status_code == 503
        assert db.get_conn() is fresh
        assert running.execute("SELECT 1").fetchone() == (1,)


def test_a_late_full_disk_error_keeps_the_new_archive(env):
    late = _broken()
    db.recover_after_fatal()
    db.get_conn()

    db.recover_after_fatal(reseed=True, error=late)

    assert db.get_settings().db_path.exists()


def test_a_request_cut_off_by_the_reset_may_try_again(env):
    try:
        with db.cursor() as cur:
            db.recover_after_fatal()
            cur.execute("SELECT 1")
    except duckdb.Error as e:
        cut_off = e
    db.get_conn()

    assert asyncio.run(api._server_err(_request(), cut_off)).status_code == 503


def test_a_real_fatal_error_breaks_one_request_only(env, monkeypatch):
    from fastapi.testclient import TestClient

    def fails():
        with db.cursor() as cur:
            cur.execute("SET debug_checkpoint_abort = 'before_header'")
            cur.execute("CREATE TABLE t AS SELECT 1 AS a")
            cur.execute("CHECKPOINT")

    client = TestClient(api.app, raise_server_exceptions=False)
    with monkeypatch.context() as m:
        m.setattr(api, "get_revision", fails)
        assert client.get("/api/health").status_code == 503
    assert client.get("/api/health").status_code == 200
