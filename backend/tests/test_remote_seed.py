"""Vercel Blob cold-start fetch (remote_seed): a small local HTTP server stands in for the Blob store.

The database used here is a tiny synthetic test fixture (one table), not FIRMS data.
"""
import os
import functools
import hashlib
import http.server
import json
import lzma
import threading

import duckdb
import pytest

from pyrosync import remote_seed


def _serve(root):
    h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(root))
    h.log_message = lambda *a: None
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), h)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


@pytest.fixture()
def store(tmp_path, monkeypatch):
    db = tmp_path / "src.duckdb"
    c = duckdb.connect(str(db)); c.execute("CREATE TABLE fixture AS SELECT range AS i FROM range(50000)"); c.close()
    raw = db.read_bytes()
    xz = lzma.compress(raw)
    prefix = "pyrosync-full/test/"
    (tmp_path / "blob" / prefix).mkdir(parents=True)
    parts = []
    for k, i in enumerate(range(0, len(xz), len(xz) // 3 + 1)):
        chunk = xz[i:i + len(xz) // 3 + 1]
        name = f"x.part-{k:02d}"
        (tmp_path / "blob" / prefix / name).write_bytes(chunk)
        parts.append({"name": name, "bytes": len(chunk), "sha256": hashlib.sha256(chunk).hexdigest()})
    man = {"prefix": prefix, "db_sha256": hashlib.sha256(raw).hexdigest(), "db_bytes": len(raw), "parts": parts}
    (tmp_path / "manifest.json").write_text(json.dumps(man))
    srv = _serve(tmp_path / "blob")
    monkeypatch.setenv("PYROSYNC_REMOTE_MANIFEST", str(tmp_path / "manifest.json"))
    monkeypatch.setenv("PYROSYNC_BLOB_BASE", f"http://127.0.0.1:{srv.server_address[1]}/")
    yield tmp_path, man
    srv.shutdown()


def test_fetch_rebuilds_and_verifies(store):
    tmp, man = store
    assert len(man["parts"]) == 3 and remote_seed.configured()
    info = remote_seed.fetch(tmp / "out.duckdb")
    assert info["bytes"] == man["db_bytes"]
    c = duckdb.connect(str(tmp / "out.duckdb"), read_only=True)
    assert c.execute("SELECT count(*) FROM fixture").fetchone()[0] == 50000


def test_corrupt_part_is_rejected(store):
    tmp, man = store
    p = tmp / "blob" / man["prefix"] / man["parts"][1]["name"]
    b = bytearray(p.read_bytes()); b[10] ^= 0xFF; p.write_bytes(bytes(b))
    with pytest.raises(remote_seed.RemoteSeedError):
        remote_seed.fetch(tmp / "out.duckdb")
    assert not (tmp / "out.duckdb").exists()


def test_store_id_from_token_without_exposing_it(monkeypatch):
    monkeypatch.delenv("PYROSYNC_BLOB_BASE", raising=False)
    monkeypatch.setenv("BLOB_READ_WRITE_TOKEN", "vercel_blob_rw_AbC123_secretpart")
    assert remote_seed.blob_base() == "https://abc123.public.blob.vercel-storage.com/"
    monkeypatch.delenv("BLOB_READ_WRITE_TOKEN")
    assert remote_seed.blob_base() is None


def test_mirror_base_takes_precedence_and_drops_prefix(store, monkeypatch):
    # SYNTHETIC fixture: the same parts served flat, as a GitHub release would serve them
    tmp, man = store
    port = os.environ["PYROSYNC_BLOB_BASE"].rsplit(":", 1)[1].strip("/")
    monkeypatch.setenv("PYROSYNC_BLOB_BASE", "http://127.0.0.1:9/")  # a blocked/unreachable store
    monkeypatch.setenv("PYROSYNC_ARCHIVE_BASE", f"http://127.0.0.1:{port}/{man['prefix']}")
    assert remote_seed.configured()
    info = remote_seed.fetch(tmp / "out2.duckdb")
    assert info["source"] == "mirror" and info["bytes"] == man["db_bytes"]


# ---------------------------------------------------------------- a server without its archive
@pytest.fixture()
def fresh(store, env, monkeypatch):
    """A public copy at its first request, with the bundled small database that answered in the past when a download had failed."""
    from pyrosync import db
    from pyrosync.config import get_settings
    small = env / "small.duckdb"
    c = duckdb.connect(str(small)); c.execute("CREATE TABLE fixture AS SELECT 1 AS i"); c.close()
    get_settings().seed_db = str(small)
    get_settings().readonly = True
    monkeypatch.setattr(db, "_failed_at", None)
    return store


def test_a_failed_download_is_said_and_not_covered_up(fresh, monkeypatch):
    """A smaller database would give other numbers for the same question, and these would be kept for a day on the way to the visitor."""
    from fastapi.testclient import TestClient
    from pyrosync import db
    from pyrosync.api import app
    monkeypatch.setenv("PYROSYNC_BLOB_BASE", "http://127.0.0.1:9/")
    client = TestClient(app, raise_server_exceptions=False)
    r = client.get("/api/inventory")
    assert r.status_code == 503 and "archive" in r.json()["detail"] and r.headers["retry-after"] and r.headers["cache-control"] == "no-store"
    # shortly afterwards nobody waits for a new attempt; later the next request tries again
    monkeypatch.setattr(remote_seed, "fetch", lambda _: pytest.fail("tried again at once"))
    assert client.get("/api/inventory").status_code == 503
    monkeypatch.undo()
    monkeypatch.setattr(db, "_failed_at", db.time.monotonic() - db.TRY_AGAIN - 1)
    monkeypatch.setenv("PYROSYNC_REMOTE_MANIFEST", str(fresh[0] / "manifest.json"))
    monkeypatch.setenv("PYROSYNC_BLOB_BASE", "http://127.0.0.1:9/")
    asked = []
    monkeypatch.setattr(remote_seed, "fetch", lambda path: asked.append(path) or (_ for _ in ()).throw(OSError("no")))
    assert client.get("/api/inventory").status_code == 503 and len(asked) == 1


def test_without_an_archive_to_download_the_bundled_database_is_used(fresh, monkeypatch):
    from pyrosync import db
    monkeypatch.delenv("PYROSYNC_REMOTE_MANIFEST")
    with db.cursor() as cur:
        assert cur.execute("SELECT count(*) FROM fixture").fetchone()[0] == 1


def test_a_part_that_breaks_off_is_asked_for_once_more(store, monkeypatch):
    tmp, _ = store
    real, calls = remote_seed._get, []

    def shaky(url, *rest):
        calls.append(url)
        if len(calls) == 2:
            raise ConnectionResetError("broken off")
        return real(url, *rest)
    monkeypatch.setattr(remote_seed, "_get", shaky)
    remote_seed.fetch(tmp / "out3.duckdb")
    assert len(calls) == 4
