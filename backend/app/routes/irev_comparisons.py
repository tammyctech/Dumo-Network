import json
import logging
import re
import shutil
from io import BytesIO
from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import AuditLog, Election, IrevComparison, PartyResult, PollingUnit, ResultSubmission, User
from ..security import require_admin
from ..political_parties import REGISTERED_POLITICAL_PARTIES
from ..services.irev_links import resolve_irev_link
from ..services.irev_geography import normalize_snapshot

router = APIRouter(prefix="/api/admin/irev-comparisons", tags=["INEC IReV Comparisons"])
UPLOAD_DIR = Path("uploads/irev_sheets").resolve()
MAX_FILE_SIZE = 5 * 1024 * 1024
ALLOWED = {"image/jpeg": (".jpg", b"\xff\xd8\xff"), "image/png": (".png", b"\x89PNG\r\n\x1a\n")}
logger = logging.getLogger(__name__)
PARTY_NAMES = dict(REGISTERED_POLITICAL_PARTIES)


def _read_image(file: UploadFile, max_size: int = MAX_FILE_SIZE) -> tuple[bytes, str]:
    if file.content_type not in ALLOWED:
        raise HTTPException(400, "Upload an IReV result sheet image in JPEG or PNG format.")
    content = file.file.read(max_size + 1)
    if not content:
        raise HTTPException(400, "The uploaded image is empty.")
    if len(content) > max_size:
        raise HTTPException(413, f"The image must not exceed {max_size // (1024 * 1024)} MB.")
    extension, signature = ALLOWED[file.content_type]
    if not content.startswith(signature):
        raise HTTPException(400, "File contents do not match the selected image type.")
    try:
        from PIL import Image
        with Image.open(BytesIO(content)) as image:
            image.verify()
    except Exception:
        raise HTTPException(400, "The uploaded image is invalid or corrupted.")
    return content, extension


def _extract_irev_figures(text: str) -> dict:
    lines = [re.sub(r"\s+", " ", line).strip() for line in text.splitlines() if line.strip()]
    def field_value(pattern: str) -> int | None:
        for index, line in enumerate(lines):
            if re.search(pattern, line, re.IGNORECASE):
                context = " ".join(lines[index:index + 2])
                numbers = re.findall(r"(?<![A-Za-z])\d[\d,]*", context)
                if numbers:
                    try:
                        return int(numbers[-1].replace(",", ""))
                    except ValueError:
                        continue
        return None

    accredited = field_value(r"accredit|accred[i1]ted")
    valid_votes = field_value(r"valid\s+votes?")
    rejected_votes = field_value(r"reject(?:ed|ions?)\s+(?:votes?|ballots?)")

    party_results: dict[str, int] = {}
    for line in lines:
        upper = line.upper()
        numbers = re.findall(r"(?<![A-Z])\d[\d,]*(?![A-Z])", upper)
        if not numbers:
            continue
        for acronym, full_name in REGISTERED_POLITICAL_PARTIES:
            acronym_match = re.search(rf"(?<![A-Z]){re.escape(acronym)}(?![A-Z])", upper)
            name_match = full_name.upper() in upper
            if acronym_match or name_match:
                try:
                    party_results[acronym] = int(numbers[-1].replace(",", ""))
                except ValueError:
                    continue
                break
    return {
        "accredited_voters": accredited,
        "valid_votes": valid_votes,
        "rejected_votes": rejected_votes,
        "party_results": party_results,
        "raw_text": text,
    }


def _comparison_data(db: Session, record: IrevComparison) -> dict:
    submission = db.get(ResultSubmission, record.submission_id)
    dumo_parties = {
        row.party: row.votes
        for row in db.scalars(select(PartyResult).where(PartyResult.submission_id == record.submission_id))
    }
    inec_parties = record.party_results
    party_names = sorted(set(dumo_parties) | set(inec_parties))
    differences = [
        {"party": party, "dumo": dumo_parties.get(party), "irev": inec_parties.get(party)}
        for party in party_names if dumo_parties.get(party) != inec_parties.get(party)
    ]
    fields = {
        "accredited_voters": {"dumo": submission.accredited_voters, "irev": record.accredited_voters},
        "valid_votes": {"dumo": submission.valid_votes, "irev": record.valid_votes},
        "rejected_votes": {"dumo": submission.rejected_votes, "irev": record.rejected_votes},
    }
    differing_fields = [name for name, values in fields.items() if values["dumo"] != values["irev"]]
    uploader = db.get(User, record.imported_by)
    return {
        "id": record.id, "submission_id": record.submission_id,
        "imported_by": uploader.full_name if uploader else "Unknown administrator",
        "imported_at": record.imported_at.isoformat(), "source_filename": record.source_filename,
        "source_url": f"/api/admin/irev-comparisons/source/{record.id}",
        "notes": record.notes, "status": "discrepancy" if differences or differing_fields else "match",
        "fields": fields, "differing_fields": differing_fields,
        "dumo_parties": dumo_parties, "irev_parties": inec_parties, "party_differences": differences,
    }


@router.post("/geography-preview")
def preview_irev_geography(snapshot: str = Form(..., max_length=1_000_000), _: User = Depends(require_admin)):
    """Preview an admin-supplied geography snapshot without changing stored data."""
    try:
        return normalize_snapshot(snapshot)
    except ValueError as exc:
        raise HTTPException(400, str(exc))


@router.get("/portal-link")
def resolve_portal_link(url: str = Query(..., min_length=1, max_length=2048), _: User = Depends(require_admin)):
    """Validate an administrator-provided navigation link, not an official result."""
    try:
        return resolve_irev_link(url)
    except ValueError as exc:
        raise HTTPException(400, str(exc))


@router.post("/ocr")
async def read_irev_sheet(
    file: UploadFile = File(...),
    _: User = Depends(require_admin),
):
    content, _extension = _read_image(file)
    if not shutil.which("tesseract"):
        raise HTTPException(503, "Image reading is unavailable on the server. Install tesseract-ocr and redeploy.")
    try:
        from PIL import Image, ImageOps, ImageEnhance
        import pytesseract
        with Image.open(BytesIO(content)) as image:
            image = ImageOps.exif_transpose(image).convert("L")
            if image.width < 1800:
                scale = 1800 / image.width
                image = image.resize((1800, int(image.height * scale)))
            image = ImageEnhance.Contrast(image).enhance(1.6)
            raw_text = pytesseract.image_to_string(image, config="--oem 1 --psm 6")
        extracted = _extract_irev_figures(raw_text)
        return {**extracted, "needs_review": True}
    except HTTPException:
        raise
    except Exception:
        logger.exception("IReV result sheet OCR failed")
        raise HTTPException(422, "Could not read this image. Enter the figures manually or upload a clearer sheet.")


@router.get("/submissions")
def comparison_submissions(
    search: str = Query(default="", max_length=120),
    limit: int = Query(default=50, ge=1, le=100),
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    query = (
        select(ResultSubmission, Election, PollingUnit, User)
        .join(Election, Election.id == ResultSubmission.election_id)
        .join(PollingUnit, PollingUnit.id == ResultSubmission.polling_unit_id)
        .join(User, User.id == ResultSubmission.agent_id)
        .where(Election.state.ilike("rivers"), PollingUnit.state.ilike("rivers"))
    )
    term = search.strip()
    if term:
        pattern = f"%{term}%"
        query = query.where(or_(
            Election.name.ilike(pattern), PollingUnit.code.ilike(pattern),
            PollingUnit.name.ilike(pattern), PollingUnit.lga.ilike(pattern),
            PollingUnit.ward.ilike(pattern), User.full_name.ilike(pattern),
        ))
    rows = db.execute(
        query.order_by(ResultSubmission.submitted_at.desc(), ResultSubmission.id.desc()).limit(limit)
    ).all()
    return {"submissions": [
        {"id": submission.id, "election": {"name": election.name},
         "polling_unit": {"code": unit.code, "name": unit.name, "lga": unit.lga, "ward": unit.ward},
         "agent": {"full_name": agent.full_name}, "submitted_at": submission.submitted_at}
        for submission, election, unit, agent in rows
    ], "limit": limit, "search": term}


@router.get("/{submission_id}")
def list_comparisons(submission_id: int, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    if db.get(ResultSubmission, submission_id) is None:
        raise HTTPException(404, "VoteWatch result submission not found.")
    records = db.scalars(
        select(IrevComparison).where(IrevComparison.submission_id == submission_id)
        .order_by(IrevComparison.imported_at.desc(), IrevComparison.id.desc())
    ).all()
    return {"comparisons": [_comparison_data(db, record) for record in records]}


@router.post("/{submission_id}", status_code=201)
async def import_irev_result(
    submission_id: int,
    file: UploadFile = File(...),
    accredited_voters: int = Form(..., ge=0),
    valid_votes: int = Form(..., ge=0),
    rejected_votes: int = Form(..., ge=0),
    party_results: str = Form(...),
    notes: str | None = Form(None, max_length=2000),
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    submission = db.get(ResultSubmission, submission_id)
    if submission is None:
        raise HTTPException(404, "VoteWatch result submission not found.")
    election = db.get(Election, submission.election_id)
    unit = db.get(PollingUnit, submission.polling_unit_id)
    if not election or not unit or (election.state or "").strip().lower() != "rivers" or (unit.state or "").strip().lower() != "rivers":
        raise HTTPException(403, "Only Rivers State results can be compared.")
    content, extension = _read_image(file)
    try:
        parsed = json.loads(party_results)
        if not isinstance(parsed, dict) or not parsed:
            raise ValueError
        normalized = {}
        for party, votes in parsed.items():
            name = str(party).strip().upper()
            if not name or len(name) > 100 or isinstance(votes, bool) or not isinstance(votes, int) or votes < 0:
                raise ValueError
            if name in normalized:
                raise ValueError
            normalized[name] = votes
    except (TypeError, ValueError, json.JSONDecodeError):
        raise HTTPException(400, "Party results must be a JSON object of party acronyms and nonnegative vote counts.")

    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    path = UPLOAD_DIR / f"{uuid4().hex}{extension}"
    try:
        path.write_bytes(content)
        record = IrevComparison(
            submission_id=submission.id, imported_by=admin.id,
            source_file_path=str(path), source_filename=(file.filename or "irev-result-sheet")[:255],
            accredited_voters=accredited_voters, valid_votes=valid_votes,
            rejected_votes=rejected_votes, party_results=normalized,
            notes=notes.strip() if notes and notes.strip() else None,
        )
        db.add(record)
        db.flush()
        db.add(AuditLog(
            user_id=admin.id, action="import_irev_comparison", table_name="irev_comparisons",
            record_id=record.id,
            new_data={"submission_id": submission.id, "source_filename": record.source_filename,
                      "party_results": normalized, "accredited_voters": accredited_voters,
                      "valid_votes": valid_votes, "rejected_votes": rejected_votes},
        ))
        db.commit()
        db.refresh(record)
        return {"comparison": _comparison_data(db, record)}
    except Exception:
        db.rollback()
        path.unlink(missing_ok=True)
        logger.exception("Could not save IReV comparison for submission %s", submission_id)
        raise HTTPException(500, "Could not save the IReV comparison.")


@router.get("/source/{comparison_id}")
def get_source(comparison_id: int, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    record = db.get(IrevComparison, comparison_id)
    if record is None:
        raise HTTPException(404, "IReV import not found.")
    path = Path(record.source_file_path).resolve()
    if not path.is_relative_to(UPLOAD_DIR) or not path.is_file():
        raise HTTPException(404, "IReV source image is unavailable.")
    media_type = "image/png" if path.suffix.lower() == ".png" else "image/jpeg"
    return FileResponse(path, media_type=media_type, filename=record.source_filename)


@router.post("/historical-2023/ocr")
async def preview_historical_2023_irev_sheet(
    file: UploadFile = File(...),
    election_id: str = Form(..., min_length=24, max_length=24),
    _: User = Depends(require_admin),
):
    """OCR an uploaded 2023 Rivers EC8A image for review; never persists or collates it."""
    if election_id != "6407de35ce35006e92182776":
        raise HTTPException(400, "This test endpoint only supports the 2023 Rivers governorship election.")
    content, _extension = _read_image(file)
    try:
        from ..services.irev_historical_ocr import extract_historical_sheet
        return extract_historical_sheet(content, election_id)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    except Exception:
        logger.exception("Historical IReV OCR preview failed")
        raise HTTPException(422, "Could not process this sheet. Try a clearer EC8A image.")
