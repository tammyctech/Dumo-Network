"""Review-first OCR for historical Rivers EC8A images.

This module proposes figures for human review. It does not authenticate sheets,
persist results, or represent an official INEC data feed.
"""
from io import BytesIO
import re

from PIL import Image, ImageEnhance, ImageOps
import pytesseract
from pytesseract import Output

from ..political_parties import REGISTERED_POLITICAL_PARTIES

ELECTION_ID = "6407de35ce35006e92182776"
MAX_IMAGE_BYTES = 5 * 1024 * 1024
UNIT_CODE = re.compile(r"30/\d{2}/\d{2}/\d{3}")


def _number_after_label(lines, pattern):
    for index, line in enumerate(lines):
        if re.search(pattern, line, re.IGNORECASE):
            candidates = re.findall(r"(?<![A-Za-z])\d[\d,]*", " ".join(lines[index:index + 2]))
            if candidates:
                try:
                    return int(candidates[-1].replace(",", ""))
                except ValueError:
                    pass
    return None


def extract_historical_sheet(image_bytes: bytes, election_id: str) -> dict:
    if election_id != ELECTION_ID:
        raise ValueError("Only the 2023 Rivers governorship election is supported")
    if not isinstance(image_bytes, bytes) or not image_bytes or len(image_bytes) > MAX_IMAGE_BYTES:
        raise ValueError("Image must be between 1 byte and 5 MB")

    with Image.open(BytesIO(image_bytes)) as original:
        original.verify()
    with Image.open(BytesIO(image_bytes)) as original:
        image = ImageOps.exif_transpose(original).convert("L")
        if image.width < 2000:
            scale = 2000 / image.width
            image = image.resize((2000, int(image.height * scale)))
        image = ImageEnhance.Contrast(image).enhance(1.7)
        data = pytesseract.image_to_data(
            image, config="--oem 1 --psm 6", output_type=Output.DICT
        )
        raw_text = pytesseract.image_to_string(image, config="--oem 1 --psm 6")

    lines = [re.sub(r"\s+", " ", line).strip() for line in raw_text.splitlines() if line.strip()]
    confidences = []
    for value in data.get("conf", []):
        try:
            confidence = float(value)
            if confidence >= 0:
                confidences.append(confidence)
        except (TypeError, ValueError):
            continue

    unit_matches = sorted(set(UNIT_CODE.findall(raw_text)))
    parties = {}
    for acronym, full_name in REGISTERED_POLITICAL_PARTIES:
        for line in lines:
            upper = line.upper()
            if re.search(rf"(?<![A-Z]){re.escape(acronym)}(?![A-Z])", upper) or full_name.upper() in upper:
                values = re.findall(r"(?<![A-Z])\d[\d,]*(?![A-Z])", upper)
                if values:
                    parties[acronym] = int(values[-1].replace(",", ""))
                break

    accredited = _number_after_label(lines, r"accredit")
    valid = _number_after_label(lines, r"valid\s+votes?")
    rejected = _number_after_label(lines, r"reject(?:ed|ions?)\s+(?:votes?|ballots?)")
    total_cast = _number_after_label(lines, r"total\s+(?:votes?\s+)?cast")
    party_sum = sum(parties.values()) if parties else None
    checks = {
        "party_sum_equals_valid_votes": (
            party_sum == valid if party_sum is not None and valid is not None else None
        ),
        "valid_plus_rejected_equals_total_cast": (
            valid + rejected == total_cast
            if valid is not None and rejected is not None and total_cast is not None else None
        ),
        "single_polling_unit_code": len(unit_matches) == 1,
    }
    return {
        "election_id": ELECTION_ID,
        "mode": "historical_ec8a_ocr_proposal",
        "live": False,
        "persisted": False,
        "official": False,
        "needs_human_review": True,
        "polling_unit_codes": unit_matches,
        "party_results": parties,
        "accredited_voters": accredited,
        "valid_votes": valid,
        "rejected_votes": rejected,
        "total_votes_cast": total_cast,
        "party_vote_sum": party_sum,
        "average_ocr_confidence": round(sum(confidences) / len(confidences), 2) if confidences else None,
        "checks": checks,
        "raw_text": raw_text[:30000],
    }
