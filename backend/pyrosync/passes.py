"""Satellite pass table (added in 2.0): when and where each satellite crossed the equator near Indonesia.

    python -m pyrosync.cli passes --granules DIR --out ../frontend/public/record/passes

Source: footprints and times of the NASA active-fire granules (MOD14, MYD14, VNP14IMG, VJ114IMG, VJ214IMG) in NASA's
Common Metadata Repository. `scripts/fetch_granules.py` downloads them; this module turns every overpass into three numbers:
equator-crossing time, equator-crossing longitude and direction. With the orbit's inclination and period that is enough to
draw the satellite, its ground track and its swath at any moment, and to tell when a scan line reached a detection.

One file per year (gzip, little-endian): `PYP1`, u16 epoch year, then per satellite: u32 passes, u32 day[n] (since epoch, delta coded),
u16 time[n] (1.5 s steps), u16 longitude[n] (0..65535 over -180..180), u8 ascending[n].
"""
from __future__ import annotations

import gzip
import struct
from dataclasses import dataclass
from datetime import date, timedelta
from pathlib import Path

import numpy as np

MAGIC = b"PYP1"
EPOCH = date(2000, 1, 1)
EPOCH_S = (EPOCH - date(1970, 1, 1)).days * 86400
EARTH_ROTATION = 0.25  # degrees per minute relative to a sun-synchronous orbit, whose plane turns with the sun
TIME_STEP = 1.5  # seconds


@dataclass(frozen=True)
class Orbit:
    """Nominal circular orbit; `day_ascending` is the direction of the daylight pass."""
    inclination: float
    period: float  # minutes
    day_ascending: bool


ORBITS = {
    "Terra": Orbit(98.2, 98.88, False),
    "Aqua": Orbit(98.2, 98.88, True),
    "SNPP": Orbit(98.7, 101.50, True),
    "N20": Orbit(98.7, 101.50, True),
    "N21": Orbit(98.7, 101.50, True),
}


def _unit(lon: np.ndarray, lat: np.ndarray) -> np.ndarray:
    lo, la = np.radians(lon), np.radians(lat)
    return np.stack([np.cos(la) * np.cos(lo), np.cos(la) * np.sin(lo), np.sin(la)], -1)


def _centre(corners: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Centre of a granule: the middle of its two scan edges. `corners` is n x 8 (lat, lon of the four corners)."""
    p = _unit(corners[:, 1::2], corners[:, 0::2])
    edge = [p[:, a] + p[:, b] for a, b in ((0, 1), (2, 3))]
    mid = sum(e / np.linalg.norm(e, axis=-1, keepdims=True) for e in edge)
    mid /= np.linalg.norm(mid, axis=-1, keepdims=True)
    return np.degrees(np.arctan2(mid[:, 1], mid[:, 0])), np.degrees(np.arcsin(np.clip(mid[:, 2], -1, 1)))


def _is_day(seconds: np.ndarray, flag: np.ndarray, lon: np.ndarray) -> np.ndarray:
    """Daylight pass: the catalogue's flag, or local solar time between 6 h and 18 h when it is missing or mixed."""
    solar = ((seconds % 86400) / 3600 + lon / 15) % 24
    return np.where(flag == 1, True, np.where(flag == 2, False, (solar > 6) & (solar < 18)))


def equator_crossings(granules: np.ndarray, orbit: Orbit) -> dict[str, np.ndarray]:
    """Rows are [start, end, flag, lat1, lon1 .. lat4, lon4] (seconds since 1970, UTC). One crossing per overpass."""
    g = granules[~np.isnan(granules[:, 3])]
    lon, lat = _centre(g[:, 3:11])
    t = (g[:, 0] + g[:, 1]) / 2
    ascending = _is_day(t, g[:, 2], lon) == orbit.day_ascending
    inc = np.radians(orbit.inclination)
    # v: angle travelled since the node. A descending pass is the mirror image of an ascending one.
    v = np.arcsin(np.clip(np.where(ascending, 1, -1) * np.sin(np.radians(lat)) / np.sin(inc), -1, 1))
    minutes = np.degrees(v) / 360 * orbit.period
    t0 = t - minutes * 60
    lon0 = lon - np.degrees(np.arctan2(np.cos(inc) * np.sin(v), np.cos(v))) + EARTH_ROTATION * minutes
    order = np.argsort(t0)
    t0, lon0, ascending = t0[order], lon0[order], ascending[order]
    group = np.cumsum(np.diff(t0, prepend=t0[:1]) > 600)  # granules of one overpass agree within seconds
    n = np.bincount(group)
    base = lon0[np.searchsorted(group, np.arange(len(n)))]
    spread = (lon0 - base[group] + 180) % 360 - 180
    return {"t": np.bincount(group, t0) / n, "lon": (base + np.bincount(group, spread) / n + 180) % 360 - 180,
            "ascending": np.bincount(group, ascending) / n > 0.5, "granules": n,
            "residual_s": np.sqrt(np.maximum(0, np.bincount(group, (t0 - (np.bincount(group, t0) / n)[group]) ** 2) / n))}


Columns = tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]  # day, time step, longitude step, direction


def _columns(p: dict[str, np.ndarray]) -> Columns:
    rel = np.asarray(p["t"]) - EPOCH_S
    day = np.floor(rel / 86400).astype("<i8")
    step = np.minimum(np.round((rel - day * 86400) / TIME_STEP), round(86400 / TIME_STEP) - 1)
    return day, step.astype("<u2"), np.round((np.asarray(p["lon"]) + 180) / 360 * 65535).astype("<u2"), np.asarray(p["ascending"]).astype("u1")


def _pack(sats: list[Columns]) -> bytes:
    parts = [MAGIC, struct.pack("<H", EPOCH.year)]
    for day, *rest in sats:
        parts += [struct.pack("<I", len(day)), np.diff(day, prepend=0).astype("<u4").tobytes(), *(c.tobytes() for c in rest)]
    return gzip.compress(b"".join(parts), 9, mtime=0)


def encode(passes: dict[str, dict[str, np.ndarray]]) -> bytes:
    """All passes of the given satellites in one table."""
    return _pack([_columns(passes[name]) for name in ORBITS])


def cut_by_year(sats: list[Columns]) -> dict[int, bytes]:
    """One table per year, so that a page loads only the year it shows. Each also holds the day before and the day after its year:
    a pass near midnight belongs to both days."""
    days = np.concatenate([day for day, *_ in sats])
    out = {}
    for year in range((EPOCH + timedelta(int(days.min()))).year, (EPOCH + timedelta(int(days.max()))).year + 1):
        first, last = (date(year, 1, 1) - EPOCH).days - 1, (date(year, 12, 31) - EPOCH).days + 1
        out[year] = _pack([tuple(c[(s[0] >= first) & (s[0] <= last)] for c in s) for s in sats])
    return out


def build(granule_dir: Path, out: Path) -> dict:
    passes = {}
    for name, orbit in ORBITS.items():
        path = granule_dir / f"{name}.npy"
        if not path.exists():
            raise FileNotFoundError(f"{path}: run scripts/fetch_granules.py first")
        passes[name] = equator_crossings(np.load(path), orbit)
    years = cut_by_year([_columns(passes[name]) for name in ORBITS])
    out.mkdir(parents=True, exist_ok=True)
    for year, blob in years.items():
        (out / f"{year}.bin").write_bytes(blob)
    return {"bytes": sum(map(len, years.values())), "years": [min(years), max(years)], "passes": {k: len(v["t"]) for k, v in passes.items()},
            "median_residual_s": {k: round(float(np.median(v["residual_s"][v["granules"] > 1])), 2) if (v["granules"] > 1).any() else None
                                  for k, v in passes.items()}}
