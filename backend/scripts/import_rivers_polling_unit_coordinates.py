"""Import Rivers polling-unit coordinates from the pinned INEC CVR extraction.

Run from backend:
    python scripts/import_rivers_polling_unit_coordinates.py          # dry run
    python scripts/import_rivers_polling_unit_coordinates.py --apply  # write

The importer only updates existing polling-unit records by their exact VoteWatch
code. It never creates units or changes identifiers.
"""
from __future__ import annotations

import argparse
import csv
import sys
from datetime import date
from pathlib import Path

from sqlalchemy import select, text

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

from app.database import SessionLocal  # noqa: E402
from app.models import PollingUnit, Ward  # noqa: E402


CSV_PATH = BACKEND_DIR / "data" / "rivers_polling_unit_coordinates.csv"
SOURCE_DATE = date(2026, 12, 23)
SOURCE_REGISTER_TOTAL = 6866
SOURCE_COORDINATE_TOTAL = 6776
SOURCE_MISSING_COORDINATES = SOURCE_REGISTER_TOTAL - SOURCE_COORDINATE_TOTAL
SOURCE = (
    "INEC CVR locator GPS coordinates; public community extraction "
    "(kcemenike/find-my-polling-unit, commit 9800e98, 2026-12-23)"
)

# The first two digits in VoteWatch's existing code format are 32 for Rivers.
# These LGA code/name pairs follow the Rivers INEC register order.
LGA_BY_CODE = {
    "01": "Abua/Odual",
    "02": "Ahoada East",
    "03": "Ahoada West",
    "04": "Akuku-Toru",
    "05": "Andoni",
    "06": "Asari-Toru",
    "07": "Bonny",
    "08": "Degema",
    "09": "Eleme",
    "10": "Emohua",
    "11": "Etche",
    "12": "Gokana",
    "13": "Ikwerre",
    "14": "Khana",
    "15": "Obio/Akpor",
    "16": "Ogba/Egbema/Ndoni",
    "17": "Ogu/Bolo",
    "18": "Okrika",
    "19": "Omuma",
    "20": "Opobo/Nkoro",
    "21": "Oyigbo",
    "22": "Port Harcourt",
    "23": "Tai",
}


def clean(value: str) -> str:
    return " ".join(value.strip().casefold().split())


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--apply",
        action="store_true",
        help="write coordinates after every record passes validation",
    )
    args = parser.parse_args()

    with CSV_PATH.open("r", encoding="utf-8-sig", newline="") as handle:
        records = list(csv.DictReader(handle))

    if len(records) != SOURCE_COORDINATE_TOTAL:
        print(f"ERROR: expected {SOURCE_COORDINATE_TOTAL:,} source coordinate rows; found {len(records):,}.")
        return 1

    errors: list[str] = []
    db = SessionLocal()
    try:
        units = {
            unit.code: unit
            for unit in db.scalars(
                select(PollingUnit).where(PollingUnit.state == "Rivers")
            ).all()
        }
        wards = {
            (clean(ward.lga), int(ward.ward_number)): ward
            for ward in db.scalars(
                select(Ward).where(Ward.state == "Rivers")
            ).all()
        }

        parameters = []
        for row_number, row in enumerate(records, start=2):
            code = row["code"].strip()
            parts = code.split("/")
            lga_code = row["lga_code"].zfill(2)
            ward_code = row["ward_code"].zfill(2)

            if (
                len(parts) != 4
                or parts[0] != "32"
                or parts[1] != lga_code
                or parts[2] != ward_code
                or len(parts[3]) != 3
                or not parts[3].isdigit()
            ):
                errors.append(f"CSV row {row_number}: invalid code structure: {code}")
                continue

            canonical_lga = LGA_BY_CODE.get(lga_code)
            if canonical_lga is None:
                errors.append(f"CSV row {row_number}: unknown LGA code {lga_code}")
                continue

            unit = units.get(code)
            if unit is None:
                errors.append(f"CSV row {row_number}: no existing unit with code {code}")
                continue

            if clean(unit.lga) != clean(canonical_lga):
                errors.append(
                    f"CSV row {row_number}: LGA mismatch for {code}: "
                    f"database has {unit.lga!r}, source code means {canonical_lga!r}"
                )
                continue

            ward = wards.get((clean(unit.lga), int(ward_code)))
            if ward is None:
                errors.append(
                    f"CSV row {row_number}: no registered ward "
                    f"{ward_code} under {unit.lga} for {code}"
                )
                continue

            if clean(unit.ward) != clean(ward.name):
                errors.append(
                    f"CSV row {row_number}: unit/ward relationship mismatch for {code}"
                )
                continue

            latitude = float(row["latitude"])
            longitude = float(row["longitude"])
            if not (4 <= latitude <= 6 and 6 <= longitude <= 8):
                errors.append(f"CSV row {row_number}: coordinate outside Rivers bounds: {code}")
                continue

            parameters.append({
                "polling_unit_id": unit.id,
                "latitude": latitude,
                "longitude": longitude,
                "source": SOURCE,
                "source_date": SOURCE_DATE,
            })

        print(f"Rivers polling units in source register: {SOURCE_REGISTER_TOTAL:,}")
        print(f"Source units without coordinates: {SOURCE_MISSING_COORDINATES:,}")
        print(f"Coordinate records in source: {len(records):,}")
        print(f"Existing Rivers polling units: {len(units):,}")
        print(f"Records passing exact-code and administrative checks: {len(parameters):,}")
        print(f"Validation errors: {len(errors):,}")

        if errors:
            for error in errors[:40]:
                print(f" - {error}")
            if len(errors) > 40:
                print(f" ... and {len(errors) - 40:,} more")
            print("No coordinates were written.")
            return 1

        if not args.apply:
            print("DRY RUN ONLY. No database changes were made.")
            print("Run again with --apply to save the validated coordinates.")
            return 0

        statement = text("""
            INSERT INTO polling_unit_coordinates
                (polling_unit_id, latitude, longitude, source, source_date)
            VALUES
                (:polling_unit_id, :latitude, :longitude, :source, :source_date)
            ON CONFLICT (polling_unit_id) DO UPDATE SET
                latitude = EXCLUDED.latitude,
                longitude = EXCLUDED.longitude,
                source = EXCLUDED.source,
                source_date = EXCLUDED.source_date
        """)
        db.execute(statement, parameters)
        db.commit()

        mapped = db.scalar(text("""
            SELECT count(*)
            FROM polling_unit_coordinates c
            JOIN polling_units p ON p.id = c.polling_unit_id
            WHERE p.state = 'Rivers'
        """)) or 0
        total = db.scalar(text("""
            SELECT count(*) FROM polling_units WHERE state = 'Rivers'
        """)) or 0
        print(f"Coordinate records imported/updated: {len(parameters):,}")
        print(f"Rivers units with coordinates after import: {mapped:,} of {total:,}")
        print(f"Rivers units still without any coordinates: {max(total - mapped, 0):,}")
        return 0
    except Exception as exc:
        db.rollback()
        print(f"ERROR: import stopped and transaction rolled back: {exc}")
        return 1
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())
