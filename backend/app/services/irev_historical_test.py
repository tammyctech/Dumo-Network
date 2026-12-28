"""Isolated historical EC8A transcription replay; no network or database writes.

Input is manually transcribed from source sheets, not an INEC API response.
Run: python -m app.services.irev_historical_test INPUT.json
"""
import argparse
import json
import re
from pathlib import Path

ELECTION_ID = "6407de35ce35006e92182776"
UNIT = re.compile(r"30/\d{2}/\d{2}/\d{3}\Z")
PARTY = re.compile(r"[A-Z][A-Z0-9-]{0,15}\Z")
LIMIT = 1000
MAX_BYTES = 2_000_000


def votes(value):
    if type(value) is not int or not 0 <= value <= 1_000_000:
        raise ValueError("Votes must be non-negative integers")
    return value


def run(data):
    if not isinstance(data, dict) or data.get("election_id") != ELECTION_ID:
        raise ValueError("Only the 2023 Rivers governorship election is supported")
    units = data.get("units")
    if not isinstance(units, list) or not 1 <= len(units) <= LIMIT:
        raise ValueError("Supply 1 to 1000 polling units")
    seen, totals, output = set(), {}, []
    for item in units:
        if not isinstance(item, dict):
            raise ValueError("Invalid unit")
        code = item.get("code")
        if not isinstance(code, str) or not UNIT.fullmatch(code) or code in seen:
            raise ValueError("Invalid or duplicate Rivers polling unit code")
        seen.add(code)
        status = item.get("status")
        if status not in ("transcribed", "unavailable"):
            raise ValueError("Unknown status")
        if status == "unavailable":
            if item.get("parties") is not None:
                raise ValueError("Unavailable unit cannot contain votes")
            output.append({"code": code, "status": status, "parties": None})
            continue
        parties = item.get("parties")
        if not isinstance(parties, dict) or not 1 <= len(parties) <= 100:
            raise ValueError("Supply transcribed party figures")
        source = item.get("source")
        if not isinstance(source, str) or not source.strip() or len(source) > 2000:
            raise ValueError("Source reference required")
        clean = {}
        for party, value in parties.items():
            if not isinstance(party, str) or not PARTY.fullmatch(party):
                raise ValueError("Invalid party code")
            clean[party] = votes(value)
            totals[party] = totals.get(party, 0) + value
        output.append({"code": code, "status": status, "parties": clean, "source": source})
    counted = sum(row["status"] == "transcribed" for row in output)
    return {"election_id": ELECTION_ID, "mode": "historical_manual_transcription",
            "live": False, "persisted": False, "official": False,
            "expected": len(output), "counted": counted, "unavailable": len(output)-counted,
            "party_totals": dict(sorted(totals.items())), "units": output}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", type=Path)
    args = parser.parse_args()
    try:
        with args.file.open("rb") as f:
            raw = f.read(MAX_BYTES + 1)
        if len(raw) > MAX_BYTES:
            raise ValueError("Input exceeds size limit")
        result = run(json.loads(raw))
        print(json.dumps(result, indent=2))
    except (OSError, UnicodeError, ValueError) as exc:
        parser.exit(1, str(exc) + "\n")


if __name__ == "__main__":
    main()
