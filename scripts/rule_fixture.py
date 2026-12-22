"""Writes frontend/src/record/rules.fixture.json: one invented daily series and what the Python rules say about it.

The pages work out seasons, critical periods and unusual days in the browser (frontend/src/record/rules.ts), so that they answer
before the analysis server is awake. This file holds both implementations to the same numbers: backend/tests/test_rule_fixture.py
fails when the Python rules change, and frontend/src/record/rules.test.ts fails when the browser gives another answer.

    PYTHONPATH=backend python scripts/rule_fixture.py
"""
from __future__ import annotations

import json
import math
import random
import sys
from datetime import date, timedelta
from pathlib import Path

from pyrosync import insights as INS
from pyrosync.query import Filters

OUT = Path(__file__).resolve().parents[1] / "frontend" / "src" / "record" / "rules.fixture.json"
START, END = date(2000, 11, 1), date(2012, 8, 20)
SCORED = date(2012, 2, 23)  # the scored window spans 29 February


def series() -> tuple[list[date], list[float | None]]:
    """A dry season around September, a small one in March, noise, quiet years, and gaps in the record."""
    rnd = random.Random(20261222)
    dates = [START + timedelta(days=k) for k in range((END - START).days + 1)]
    strength = {y: rnd.uniform(0.25, 2.6) for y in range(2000, 2013)}
    vals: list[float | None] = []
    for d in dates:
        t = d.timetuple().tm_yday
        base = 6 + 160 * strength[d.year] * math.exp(-(((t - 255) / 34) ** 2)) + 40 * math.exp(-(((t - 72) / 16) ** 2))
        vals.append(round(max(0.0, base * rnd.lognormvariate(0, 0.45) - 3), 3))
    for a, b in ((date(2001, 6, 16), date(2001, 7, 2)), (date(2004, 9, 3), date(2004, 9, 5)), (date(2007, 1, 1), date(2007, 5, 30)), (date(2012, 3, 1), date(2012, 3, 2))):
        for k in range((a - START).days, (b - START).days + 1):
            vals[k] = None
    return dates, vals


def rounded(x):
    if isinstance(x, bool) or x is None or isinstance(x, (str, int)):
        return x
    if isinstance(x, float):
        return round(x, 6)
    if isinstance(x, dict):
        return {k: rounded(v) for k, v in x.items()}
    return [rounded(v) for v in x]


def keep(rows: list[dict], names: tuple[str, ...]) -> list[dict]:
    return [{k: r.get(k) for k in names} for r in rows]


def build() -> dict:
    dates, vals = series()
    whole = Filters(start=START, end=END, aoi="none", grid=0.25)
    saved = INS._history, INS.envelope
    INS._history = lambda f, s, m: (f.model_copy(update={"start": START}), dates, vals)
    INS.envelope = lambda f, m, **kw: kw
    try:
        reg = INS._regime(whole, "MODIS", "detections")
        crit = {p: INS._critical(whole, "MODIS", "detections", p, 3, 1, 1000) for p in (85, 90, 95)}
        an = INS._anomaly(whole.model_copy(update={"start": SCORED}), "MODIS", "detections")
    finally:
        INS._history, INS.envelope = saved
    score = ("value", "z", "band", "state", "reference_median", "reference_p25", "reference_p75", "higher_than_pct")
    return rounded({
        "note": "Invented numbers. Written by scripts/rule_fixture.py; do not edit by hand.",
        "start": START.isoformat(), "end": END.isoformat(), "values": vals,
        "regime": {"reference_years": reg["reference_years"], "weeks": keep(reg["weeks"], ("median", "p10", "p90", "n_years")), "focus_weeks": reg["focus_weeks"],
                   "peak_week": reg["peak_week"]["week"], "season": {k: keep([v], ("median_doy", "p10_doy", "p90_doy", "n_years"))[0] for k, v in reg["season"].items()},
                   "by_year": keep(reg["season_by_year"], ("year", "total", "onset", "peak", "end")), "variability": reg["variability"],
                   "median": reg["tracker"]["envelope"]["median"], "status": {k: v for k, v in reg["tracker"]["status"].items() if k != "sentence"}},
        "critical": {str(p): {"periods": keep(c["periods"], ("start", "end", "duration_days", "peak", "peak_date", "total", "excess", "rank")),
                              "weeks": keep(c["readiness"]["weeks"], ("years_known", "years_critical")), "by_year": c["readiness"]["by_year"],
                              "thresholds": c["thresholds_by_year"]} for p, c in crit.items()},
        "anomaly": {"from": SCORED.isoformat(), "days": keep(an["days"], ("date", *score)), "weeks": keep(an["weeks"], ("year", "week", *score)), "by_band": an["summary"]["by_band"], "max": an["summary"]["max"]["date"]},
    })


def main() -> int:
    OUT.write_text(json.dumps(build(), separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
    print(f"{OUT.name}: {OUT.stat().st_size / 1024:.0f} kB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
