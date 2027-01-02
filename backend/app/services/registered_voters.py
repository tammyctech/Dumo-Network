"""Registered voters for each polling unit.

app/data/unit_voters.json is a copy of UNIT_VOTERS in frontend/src/constants/registeredVoters.ts:
LGA, then ward, then the figures in polling-unit number order.
"""
import json
import re
from functools import lru_cache
from pathlib import Path


@lru_cache(maxsize=1)
def _figures() -> dict:
    return json.loads((Path(__file__).parent.parent / "data" / "unit_voters.json").read_text())


def _key(value: str) -> str:
    return re.sub(r"[^a-z0-9]", "", value.lower())


def registered_voters(unit) -> int | None:
    """The unit's registered voters, or None where there is no figure to check against."""
    lga, ward, code = (getattr(unit, name, None) for name in ("lga", "ward", "code"))
    if not all(isinstance(value, str) for value in (lga, ward, code)):
        return None
    number = re.findall(r"\d+", code)
    units = _figures().get(_key(lga), {}).get(_key(ward), [])
    position = int(number[-1]) - 1 if number else -1
    return units[position] if 0 <= position < len(units) else None
