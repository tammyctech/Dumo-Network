import json
import logging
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

router = APIRouter(prefix="/api/admin/irev-comparisons", tags=["INEC IReV Comparisons"])
UPLOAD_DIR = Path("uploads/irev_sheets").resolve()
MAX_FILE_SIZE = 5 * 1024 * 1024
ALLOWED = {"image/jpeg": (".jpg", b"\xff\xd8\xff"), "image/png": (".png", b"\x89PNG\r\n\x1a\n")}
logger = logging.getLogger(__name__)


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
        raise HTTPException(404, "Dumo result submission not found.")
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
        raise HTTPException(404, "Dumo result submission not found.")
    election = db.get(Election, submission.election_id)
    unit = db.get(PollingUnit, submission.polling_unit_id)
    if not election or not unit or (election.state or "").strip().lower() != "rivers" or (unit.state or "").strip().lower() != "rivers":
        raise HTTPException(403, "Only Rivers State results can be compared.")
    if file.content_type not in ALLOWED:
        raise HTTPException(400, "Upload an IReV result sheet image in JPEG or PNG format.")
    content = await file.read(MAX_FILE_SIZE + 1)
    if not content:
        raise HTTPException(400, "The uploaded image is empty.")
    if len(content) > MAX_FILE_SIZE:
        raise HTTPException(413, "The image must not exceed 5 MB.")
    extension, signature = ALLOWED[file.content_type]
    if not content.startswith(signature):
        raise HTTPException(400, "File contents do not match the selected image type.")
    try:
        from PIL import Image
        with Image.open(BytesIO(content)) as image:
            image.verify()
    except Exception:
        raise HTTPException(400, "The uploaded image is invalid or corrupted.")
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
