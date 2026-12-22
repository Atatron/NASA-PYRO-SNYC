"""Vercel entry point for the read-only online demo of PyroSync.

Vercel serves frontend/dist as static files and routes /api/* here (see vercel.json).
On first use the full archive (all five satellites) is downloaded from Vercel Blob into /tmp
(see backend/pyrosync/remote_seed.py and deploy/blob/). While that fails, questions get a 503 and the
pages show what the packed record holds. Imports and FIRMS refresh are disabled.
"""
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "backend"))
os.environ.setdefault("PYROSYNC_READONLY", "1")
os.environ.setdefault("PYROSYNC_DATA_DIR", "/tmp/pyrosync")
os.environ.setdefault("PYROSYNC_REMOTE_MANIFEST", os.path.join(ROOT, "deploy", "blob", "manifest.json"))
# The instance has 2 GB for everything, and the 352 MB database in /tmp counts too. Counting happens in arrays of about 200 MB
# (backend/pyrosync/columns.py), so DuckDB only looks up single records; left alone it would size itself from the host.
os.environ.setdefault("PYROSYNC_DUCKDB_MEMORY", "400MB")
os.environ.setdefault("PYROSYNC_DUCKDB_THREADS", "2")
os.environ.setdefault("PYROSYNC_CACHE_MB", "150")
os.environ.setdefault("PYROSYNC_EXPORT_MAX_ROWS", "1500000")  # more than the busiest month, and done well within the time limit
os.environ.setdefault("PYROSYNC_SEED_DB", os.path.join(ROOT, "deploy", "pyrosync-demo.duckdb"))  # only without a manifest

from pyrosync.api import app  # noqa: E402
from pyrosync.gate import OneAtATime  # noqa: E402


# ---- CDN caching for the read-only demo (deployment layer only; no data logic) ----
# The demo database never changes within a deployment, so identical GET requests return identical JSON.
# Successful answers are cached at Vercel's edge for a day (a new deployment purges the cache), the last days of the live
# feed for ten minutes. Endpoints that speak for one instance are never cached: health, FIRMS, import and job status.
_NO_CDN = ("/api/health", "/api/firms", "/api/imports", "/api/uploads", "/api/imagery", "/api/aoi")
_CDN_VALUE = b"public, max-age=0, s-maxage=86400, stale-while-revalidate=604800"
_CDN_LIVE = b"public, max-age=0, s-maxage=600"


class _CdnCache:
    """Pure ASGI middleware: adds an edge Cache-Control header to successful, cacheable GET answers."""

    def __init__(self, asgi):
        self.asgi = asgi

    async def __call__(self, scope, receive, send):
        path = scope.get("path", "") if scope.get("type") == "http" else ""
        cacheable = (scope.get("method") == "GET" and path.startswith("/api/") and not path.startswith(_NO_CDN)
                     and os.environ.get("PYROSYNC_READONLY") == "1")
        if not cacheable:
            return await self.asgi(scope, receive, send)

        async def send_with_cache(msg):
            if msg["type"] == "http.response.start" and msg.get("status") == 200:
                headers = [(k, v) for k, v in msg.get("headers", []) if k.lower() != b"cache-control"]
                headers.append((b"cache-control", _CDN_LIVE if path == "/api/insights/now" else _CDN_VALUE))
                msg = {**msg, "headers": headers}
            await send(msg)
        return await self.asgi(scope, receive, send_with_cache)


app.add_middleware(_CdnCache)
# Requests that only read a setting or wait for another server do not queue.
app.add_middleware(OneAtATime, free=("/api/health", "/api/regions", "/api/imagery", "/api/firms", "/api/insights/now"))
app.add_middleware(OneAtATime, only=("/api/export/observations.zip",), whole=True, most=4)  # read from the database while it is sent
