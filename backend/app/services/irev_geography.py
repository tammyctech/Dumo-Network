"""Normalize an administrator-supplied IReV geography snapshot (no network access)."""
import json
import re

ID = re.compile(r"^[A-Za-z0-9_-]{1,80}$")


def normalize_snapshot(raw: str) -> dict:
    if len(raw) > 1_000_000:
        raise ValueError("Snapshot exceeds 1 MB.")
    try:
        data = json.loads(raw)
    except (ValueError, TypeError):
        raise ValueError("Snapshot must be valid JSON.")
    if not isinstance(data, dict) or not isinstance(data.get("state"), str) or data["state"].strip().casefold() != "rivers":
        raise ValueError("Snapshot must contain state: Rivers and an lgas array.")
    seen = set()
    count = 0
    def node(value, level, children=None, depth=0):
        nonlocal count
        if not isinstance(value, dict):
            raise ValueError("Each geography entry must be an object.")
        ident, name = value.get("id"), value.get("name")
        if not isinstance(ident, str) or not ID.fullmatch(ident) or not isinstance(name, str) or not name.strip() or len(name) > 200:
            raise ValueError("Each geography entry needs a valid string id and name.")
        key = (level, ident)
        if key in seen:
            raise ValueError("Duplicate geography identifier: " + ident)
        seen.add(key)
        count += 1
        if count > 20000:
            raise ValueError("Snapshot exceeds 20,000 geography entries.")
        result = {"id": ident, "name": name.strip()}
        if level == "polling_unit":
            code = value.get("code")
            if not isinstance(code, str) or not re.fullmatch(r"30/\\d{2}/\\d{2}/\\d{3}", code):
                raise ValueError("Polling units require a Rivers INEC code, e.g. 30/18/07/001.")
            result["code"] = code
        if children:
            items = value.get(children)
            if not isinstance(items, list):
                raise ValueError("Each " + level + " needs a " + children + " array.")
            child_level, next_children = {"wards": ("ward", "polling_units"), "polling_units": ("polling_unit", None)}.get(children, ("lga", "wards"))
            result[children] = [node(item, child_level, next_children, depth+1) for item in items]
        return result
    lgas = data.get("lgas")
    if not isinstance(lgas, list):
        raise ValueError("Snapshot must contain an lgas array.")
    result = [node(item, "lga", "wards") for item in lgas]
    return {"state": "Rivers", "lgas": result, "counts": {"lgas": len(result),
            "wards": sum(len(x["wards"]) for x in result),
            "polling_units": sum(len(w["polling_units"]) for x in result for w in x["wards"])},
            "source_status": "administrator_supplied_unverified", "persisted": False}
