"""The browser repeats the season, critical-period and anomaly rules (frontend/src/record/rules.ts). The fixture both sides are
tested with must stay what the Python rules say today: run `python scripts/rule_fixture.py` after changing a rule on purpose."""
import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]


def test_fixture_is_current():
    sys.path.insert(0, str(ROOT / "scripts"))
    try:
        import rule_fixture
    finally:
        sys.path.pop(0)
    if not rule_fixture.OUT.exists():
        pytest.skip("frontend sources are not part of this checkout")
    assert json.loads(rule_fixture.OUT.read_text(encoding="utf-8")) == json.loads(json.dumps(rule_fixture.build()))
