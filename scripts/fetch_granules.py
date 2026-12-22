#!/usr/bin/env python3
"""Download the footprint and time of every NASA active-fire granule over the equator near Indonesia (added in 2.0).

    python scripts/fetch_granules.py --out granules --end 2026-11-16
    python -m pyrosync.cli passes --granules granules --out frontend/public/record/passes.bin

Source: NASA's Common Metadata Repository (public, no key). Only metadata is read, no imagery. About 270,000 granules, ten
minutes. Writes one .npy per satellite with rows [start, end, day/night flag, lat1, lon1 .. lat4, lon4], times in seconds
since 1970 UTC. The equator between 78 E and 158 E is enough: every overpass that can see Indonesia crosses it there.
"""
from __future__ import annotations

import argparse
import ssl
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

import httpx
import numpy as np

URL = "https://cmr.earthdata.nasa.gov/search/granules.json"
BOX = "78,-0.05,158,0.05"
PAGE = 2000
RETRIES = 6
PRODUCTS = {  # satellite: collection, version, first day to ask for
    "Terra": ("MOD14", "061", "2000-10-31"), "Aqua": ("MYD14", "061", "2002-07-03"), "SNPP": ("VNP14IMG", "002", "2012-01-18"),
    "N20": ("VJ114IMG", "002", "2018-01-01"), "N21": ("VJ214IMG", "002", "2023-01-01"),
}
FLAG = {"DAY": 1, "NIGHT": 2}


def seconds(stamp: str) -> int:
    return int(np.datetime64(stamp[:19]).astype("int64"))


def row(entry: dict) -> list[float] | None:
    polygon = (entry.get("polygons") or [None])[0]
    if not polygon:
        return None
    q = [float(x) for x in polygon[0].split()]
    corners = q[:8] if len(q) == 10 else [np.nan] * 8  # four corners, first one repeated
    return [seconds(entry["time_start"]), seconds(entry["time_end"]), FLAG.get(entry.get("day_night_flag"), 0), *corners]


def get_page(client: httpx.Client, params: dict, after: str | None) -> httpx.Response:
    headers = {"CMR-Search-After": after} if after else {}
    for attempt in range(RETRIES):
        try:
            r = client.get(URL, params=params, headers=headers)
            r.raise_for_status()
            return r
        except httpx.HTTPError as e:
            if attempt == RETRIES - 1:
                raise
            print(f"  retry after {type(e).__name__}", file=sys.stderr, flush=True)
            time.sleep(3 * (attempt + 1))
    raise AssertionError("unreachable")


def download(name: str, end: date, out: Path) -> tuple[str, int]:
    product, version, start = PRODUCTS[name]
    params = {"short_name": product, "version": version, "temporal": f"{start}T00:00:00Z,{end.isoformat()}T00:00:00Z",
              "bounding_box": BOX, "page_size": PAGE, "sort_key": "start_date"}
    rows: list[list[float]] = []
    after, seen = None, 0
    # the operating system's certificate store: works behind local certificate authorities, verification stays on
    with httpx.Client(timeout=120, verify=ssl.create_default_context(), headers={"User-Agent": "pass-table-builder"}) as client:
        while True:
            r = get_page(client, params, after)
            entries, hits = r.json()["feed"]["entry"], int(r.headers["cmr-hits"])
            rows += [x for x in map(row, entries) if x]
            seen += len(entries)
            after = r.headers.get("cmr-search-after")
            print(f"{name}: {seen:,} of {hits:,}", flush=True)
            if not entries or not after or seen >= hits:
                break
    np.save(out / f"{name}.npy", np.array(rows, float))
    return name, len(rows)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", required=True, type=Path)
    ap.add_argument("--end", type=date.fromisoformat, default=date.today(), help="first day not to download")
    ap.add_argument("--satellites", nargs="*", choices=list(PRODUCTS), default=list(PRODUCTS))
    a = ap.parse_args()
    a.out.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(len(PRODUCTS)) as pool:
        for name, n in pool.map(lambda s: download(s, a.end, a.out), a.satellites):
            print(f"{name}: {n:,} granules written")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
