"""Normalize documented-by-configuration source records; no live requests or persistence."""
import argparse
import json
import re
from pathlib import Path

ELECTION_ID = re.compile(r"^[0-9a-fA-F]{24}$")
UNIT_CODE = re.compile(r"^30/\d{2}/\d{2}/\d{3}$")
MAX_BYTES = 1_000_000


def normalize_response(raw: str, election_id: str, ward_id: str, *, complete: bool = False) -> dict:
    """Input is an explicit adapter contract, not an assumed INEC wire format."""
    if not isinstance(election_id, str) or not ELECTION_ID.fullmatch(election_id):
        raise ValueError("Invalid election ID")
    if not isinstance(ward_id, str) or not ward_id.strip() or len(ward_id) > 100:
        raise ValueError("Invalid ward ID")
    if not isinstance(complete, bool):
        raise ValueError("complete must be boolean")
    if not isinstance(raw, str) or len(raw.encode("utf-8")) > MAX_BYTES:
        raise ValueError("Response exceeds limit or is not text")
    try:
        records = json.loads(raw)
    except ValueError as exc:
        raise ValueError("Invalid JSON") from exc
    if not isinstance(records, list) or len(records) > 1000:
        raise ValueError("Expected a bounded list")
    seen = set()
    results = []
    for record in records:
        if not isinstance(record, dict):
            raise ValueError("Invalid record")
        code, uploaded = record.get("code"), record.get("uploaded")
        if not isinstance(code, str) or not UNIT_CODE.fullmatch(code):
            raise ValueError("Invalid Rivers polling unit code")
        if code in seen:
            raise ValueError("Duplicate polling unit")
        seen.add(code)
        if uploaded is not None and not isinstance(uploaded, bool):
            raise ValueError("uploaded must be true, false or null")
        results.append({"code": code, "status": "uploaded" if uploaded is True else
                        "not_uploaded" if uploaded is False and complete else "unknown"})
    return {"election_id": election_id.lower(), "ward_id": ward_id.strip(),
            "complete": complete, "records": results, "live": False,
            "persisted": False}


def main():
    parser = argparse.ArgumentParser(description="Replay a local normalized IReV fixture")
    parser.add_argument("file", type=Path)
    parser.add_argument("--election-id", required=True)
    parser.add_argument("--ward-id", required=True)
    parser.add_argument("--complete", action="store_true")
    args = parser.parse_args()
    try:
        with args.file.open("rb") as source:
            raw = source.read(MAX_BYTES + 1).decode("utf-8")
        print(json.dumps(normalize_response(raw, args.election_id, args.ward_id,
                                           complete=args.complete), indent=2))
    except (OSError, UnicodeError, ValueError) as exc:
        parser.exit(1, str(exc) + "\n")


if __name__ == "__main__":
    main()
