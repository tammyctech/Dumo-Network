import hashlib
import json
import logging
from io import BytesIO
from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, Response
from PIL import Image, ImageOps
from sqlalchemy import and_, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import AuditLog, Election, PartyResult, PollingUnit, PublicResultReport, ResultEvidence, ResultFlag, ResultSubmission, Ward
from ..political_parties import REGISTERED_PARTY_ACRONYMS, REGISTERED_POLITICAL_PARTIES
from ..security import require_admin
from ..services.photo_screening import screen_photo
from ..services.push_service import push_admins
from ..services.registered_voters import registered_voters
from ..services.result_flags import AI_REASONS, anomalies
from ..services.sheet_check import looks_like_sheet
from .notifications import create_notification_event
from .irev_comparisons import _read_image

router = APIRouter(prefix="/api/public-result-reports", tags=["Public Result Sheet Reports"])
logger = logging.getLogger(__name__)


def _announce(db: Session, unit: PollingUnit, report_id: int | None = None) -> None:
    """Tell every phone that a public sheet has arrived. Sent when the record is committed."""
    create_notification_event(
        db, title="Public result uploaded",
        body=f"A result sheet was uploaded for {unit.code} - {unit.name}, {unit.lga}. Not yet verified.",
        kind="result", url=f"/results?sheet={report_id}" if report_id else "/results")


def _clean_image(content: bytes, extension: str) -> bytes:
    """Re-encode submitted evidence so camera location and other EXIF data is dropped."""
    try:
        with Image.open(BytesIO(content)) as source:
            image = ImageOps.exif_transpose(source).convert("RGB")
            output = BytesIO()
            image.save(output, format="JPEG" if extension == ".jpg" else "PNG", optimize=True)
            return output.getvalue()
    except Exception:
        raise HTTPException(400, "The uploaded result-sheet image is invalid or corrupted.")


DUPLICATE_MESSAGE = "This photo has already been submitted. Take a new photo of the result sheet at this polling unit."


def _pixel_hash(content: bytes) -> str:
    """Fingerprint the picture itself, so renaming it or editing hidden data does not evade the check."""
    with Image.open(BytesIO(content)) as image:
        return hashlib.sha256(f"{image.size}".encode() + image.convert("RGB").tobytes()).hexdigest()


def _thumbnail(content: bytes) -> tuple[float, bytes]:
    with Image.open(BytesIO(content)) as image:
        return image.width / image.height, image.convert("L").resize((64, 64), Image.Resampling.BOX).tobytes()


def _same_picture(first: tuple[float, bytes], second: tuple[float, bytes]) -> bool:
    """One picture saved twice, at another size or quality. A new photograph differs far more."""
    if abs(first[0] - second[0]) > 0.02:
        return False
    return sum(abs(a - b) for a, b in zip(first[1], second[1])) / len(first[1]) <= 2.5


def _copy_at_unit(db: Session, clean: bytes, election_id: int, polling_unit_id: int,
                  submission_id: int | None = None) -> bool:
    """Whether a copy of this picture is already held for this unit, by the public, an agent or an admin."""
    public = db.scalars(select(PublicResultReport.image_data).where(
        PublicResultReport.election_id == election_id,
        PublicResultReport.polling_unit_id == polling_unit_id,
        PublicResultReport.verification_status != "rejected",
        PublicResultReport.image_data.is_not(None)))
    signed = select(ResultEvidence.image_data).join(
        ResultSubmission, ResultSubmission.id == ResultEvidence.submission_id).where(
        ResultSubmission.election_id == election_id,
        ResultSubmission.polling_unit_id == polling_unit_id,
        ResultEvidence.image_data.is_not(None))
    if submission_id is not None:
        signed = signed.where(ResultSubmission.id != submission_id)
    new = _thumbnail(clean)
    for stored in [*public, *db.scalars(signed)]:
        try:
            if _same_picture(new, _thumbnail(stored)):
                return True
        except Exception:
            continue  # An unreadable old photo cannot be compared.
    return False


def _reasons(report: PublicResultReport, unit: PollingUnit) -> list[str]:
    """Why this public sheet is flagged, if it is."""
    photo = [AI_REASONS[report.ai_flag]] if report.ai_flag in AI_REASONS else []
    return photo + [message for _, _, message in anomalies(
        report.accredited_voters, report.valid_votes, report.rejected_votes, report.party_results,
        registered_voters(unit))]


@router.get("/options")
def public_options(db: Session = Depends(get_db)):
    elections = db.scalars(
        select(Election).where(Election.is_active.is_(True), Election.state.ilike("rivers"))
        .order_by(Election.election_date.desc(), Election.id.desc())
    ).all()
    units = db.execute(
        select(
            PollingUnit.id,
            PollingUnit.code,
            PollingUnit.name,
            PollingUnit.lga,
            PollingUnit.ward,
            Ward.ward_number,
        )
        .outerjoin(
            Ward,
            and_(
                func.lower(func.trim(Ward.state)) == func.lower(func.trim(PollingUnit.state)),
                func.lower(func.trim(Ward.lga)) == func.lower(func.trim(PollingUnit.lga)),
                func.lower(func.trim(Ward.name)) == func.lower(func.trim(PollingUnit.ward)),
            ),
        )
        .where(PollingUnit.state.ilike("rivers"))
        .order_by(PollingUnit.lga, Ward.ward_number, PollingUnit.ward, PollingUnit.code)
    ).all()
    return {
        "elections": [{"id": election.id, "name": election.name} for election in elections],
        "polling_units": [
            {
                "id": row.id,
                "code": row.code,
                "name": row.name,
                "lga": row.lga,
                "ward": row.ward,
                "ward_number": row.ward_number,
            }
            for row in units
        ],
        "parties": [{"acronym": acronym, "name": name} for acronym, name in REGISTERED_POLITICAL_PARTIES],
    }


@router.get("/submitted-units")
def submitted_units(election_id: int = Query(..., gt=0), db: Session = Depends(get_db)):
    """Polling units that already have a result, from the public or from an agent."""
    public = db.scalars(select(PublicResultReport.polling_unit_id).where(
        PublicResultReport.election_id == election_id,
        PublicResultReport.verification_status.not_in(["rejected", "held"]),
    )).all()
    agents = db.scalars(select(ResultSubmission.polling_unit_id).where(
        ResultSubmission.election_id == election_id,
        ResultSubmission.verification_status != "rejected",
    )).all()
    return {"polling_unit_ids": sorted(set(public) | set(agents))}


@router.post("", status_code=201)
async def submit_public_report(
    election_id: int = Form(..., gt=0),
    polling_unit_id: int = Form(..., gt=0),
    accredited_voters: int = Form(..., ge=0),
    valid_votes: int = Form(..., ge=0),
    rejected_votes: int = Form(..., ge=0),
    party_results: str = Form(...),
    file: UploadFile = File(...),
    confirm_suspect: bool = Form(False),
    db: Session = Depends(get_db),
):
    election = db.get(Election, election_id)
    unit = db.get(PollingUnit, polling_unit_id)
    if not election or not election.is_active or (election.state or "").strip().lower() != "rivers":
        raise HTTPException(404, "No active Rivers State election was found.")
    if not unit or (unit.state or "").strip().lower() != "rivers":
        raise HTTPException(404, "Rivers State polling unit was not found.")
    try:
        parsed = json.loads(party_results)
        if not isinstance(parsed, dict) or not parsed:
            raise ValueError
        normalized = {}
        for party, votes in parsed.items():
            acronym = str(party).strip().upper()
            if acronym not in REGISTERED_PARTY_ACRONYMS or isinstance(votes, bool) or not isinstance(votes, int) or votes < 0:
                raise ValueError
            normalized[acronym] = votes
        if sum(normalized.values()) != valid_votes:
            raise ValueError
        if valid_votes + rejected_votes > accredited_voters:
            raise ValueError
    except (TypeError, ValueError, json.JSONDecodeError):
        raise HTTPException(400, "Check the party figures. Their total must equal valid votes, and votes cannot exceed accredited voters.")

    content, extension = _read_image(file, max_size=50 * 1024 * 1024)
    clean = _clean_image(content, extension)
    image_hash = _pixel_hash(clean)
    if db.scalar(select(PublicResultReport.id).where(PublicResultReport.image_hash == image_hash)) \
            or db.scalar(select(ResultEvidence.id).where(ResultEvidence.image_data == clean).limit(1)) \
            or _copy_at_unit(db, clean, election_id, unit.id):
        raise HTTPException(409, DUPLICATE_MESSAGE)
    flag = await run_in_threadpool(screen_photo, clean)
    # Without an AI answer, a photo with none of the form's words on it is still caught.
    if flag in (None, "not_checked") and await run_in_threadpool(looks_like_sheet, clean) is False:
        flag = "not_a_result_sheet"
    suspect = flag not in (None, "none", "not_checked")
    if suspect and not confirm_suspect:
        raise HTTPException(428, f"This photo may not be a genuine result sheet ({flag.replace('_', ' ')}). "
                                 "Take a clear photo of the original sheet, or send it for an administrator to check.")
    filename = f"{uuid4().hex}{extension}"
    try:
        report = PublicResultReport(
            election_id=election.id,
            polling_unit_id=unit.id,
            image_path=filename,
            image_data=clean,
            image_hash=image_hash,
            accredited_voters=accredited_voters,
            valid_votes=valid_votes,
            rejected_votes=rejected_votes,
            party_results=normalized,
            ai_flag=flag,
            verification_status="held" if suspect else "unverified",
        )
        db.add(report)
        # A held sheet stays hidden, so it is announced only if an administrator approves it.
        if not suspect:
            db.flush()
            _announce(db, unit, report.id)
        db.commit()
        db.refresh(report)
        reasons = _reasons(report, unit)
        place = f"{unit.code} - {unit.name}, {unit.lga}"
        push_admins(db, kind="admin_sheet", title="Flagged Result Upload" if reasons else "Public Result Sheet",
                    body=f"{place}. Why: {' '.join(reasons)} Open Results, then Public." if reasons
                    else f"{place}. Open Results, then Public.")
        return {
            "id": report.id,
            "verification_status": report.verification_status,
            "submitted_at": report.submitted_at.isoformat(),
            "message": ("Your sheet was received and is hidden until an administrator checks it." if suspect else
                        "Result sheet received. Figures are public and remain unverified until independently reviewed."),
        }
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, DUPLICATE_MESSAGE)
    except Exception:
        db.rollback()
        logger.exception("Could not save public result report")
        raise HTTPException(500, "Could not save this result sheet. Please try again.")
    finally:
        await file.close()


@router.get("")
def list_public_reports(
    election_id: int = Query(..., gt=0),
    polling_unit_id: int = Query(..., gt=0),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(PublicResultReport).where(
            PublicResultReport.election_id == election_id,
            PublicResultReport.polling_unit_id == polling_unit_id,
            PublicResultReport.verification_status.not_in(["rejected", "held"]),
        ).order_by(PublicResultReport.submitted_at.desc(), PublicResultReport.id.desc()).limit(20)
    ).all()
    return {"reports": [
        {
            "id": row.id,
            "accredited_voters": row.accredited_voters,
            "valid_votes": row.valid_votes,
            "rejected_votes": row.rejected_votes,
            "party_results": row.party_results,
            "verification_status": row.verification_status,
            "submitted_at": row.submitted_at.isoformat(),
            "source_url": f"/api/public-result-reports/{row.id}/sheet",
        }
        for row in rows
    ]}


STATUS_WORDS = {"verified": "Verified", "disputed": "Disputed", "counted": "Approved by an administrator",
                "under_review": "Under review", "correction_requested": "Correction requested"}


@router.get("/notice")
def result_notice(result: int | None = Query(None, gt=0), sheet: int | None = Query(None, gt=0),
                  db: Session = Depends(get_db)):
    """The figures and sheet behind a "result uploaded" notification. Public, and never says who sent it."""
    if sheet:
        record = db.get(PublicResultReport, sheet)
        if record is None or record.verification_status in ("held", "rejected"):
            raise HTTPException(404, "Result not found.")
        parties = record.party_results
        sheets = [f"/api/public-result-reports/{record.id}/sheet"]
    else:
        record = db.get(ResultSubmission, result) if result else None
        if record is None:
            raise HTTPException(404, "Result not found.")
        parties = {row.party: row.votes for row in db.scalars(
            select(PartyResult).where(PartyResult.submission_id == record.id))}
        sheets = [f"/api/public-result-reports/notice/photo/{photo}" for photo in db.scalars(
            select(ResultEvidence.id).where(
                ResultEvidence.submission_id == record.id, ResultEvidence.image_data.is_not(None)
            ).order_by(ResultEvidence.id))]
    unit = db.get(PollingUnit, record.polling_unit_id)
    election = db.get(Election, record.election_id)
    if unit is None or election is None or unit.state.lower() != "rivers":
        raise HTTPException(404, "Result not found.")
    return {
        "election": election.name,
        "status": STATUS_WORDS.get(record.verification_status, "Not yet verified"),
        "submitted_at": record.submitted_at.isoformat(),
        "polling_unit": {"code": unit.code, "name": unit.name, "ward": unit.ward, "lga": unit.lga},
        "accredited_voters": record.accredited_voters,
        "valid_votes": record.valid_votes,
        "rejected_votes": record.rejected_votes,
        "party_results": [{"party": party, "votes": votes}
                          for party, votes in sorted(parties.items(), key=lambda item: -item[1]) if votes > 0],
        "sheets": sheets,
    }


@router.get("/notice/photo/{evidence_id}")
def result_notice_photo(evidence_id: int, db: Session = Depends(get_db)):
    """The sheet an agent or administrator sent with a result."""
    photo = db.scalar(select(ResultEvidence.image_data).where(ResultEvidence.id == evidence_id))
    if not photo:
        raise HTTPException(404, "Result-sheet image is unavailable.")
    return Response(content=photo, media_type="image/png" if photo.startswith(b"\x89PNG") else "image/jpeg")


@router.get("/recent")
def recent_public_reports(db: Session = Depends(get_db), _=Depends(require_admin)):
    """The latest public sheets for the active election, across all polling units."""
    rows = db.execute(
        select(PublicResultReport, PollingUnit)
        .join(PollingUnit, PollingUnit.id == PublicResultReport.polling_unit_id)
        .join(Election, Election.id == PublicResultReport.election_id)
        .where(Election.is_active.is_(True), Election.state.ilike("rivers"))
        .order_by(PublicResultReport.submitted_at.desc(), PublicResultReport.id.desc())
        .limit(50)
    ).all()
    return {"reports": [
        {
            "id": report.id,
            "polling_unit": {"code": unit.code, "name": unit.name, "lga": unit.lga, "ward": unit.ward},
            "accredited_voters": report.accredited_voters,
            "valid_votes": report.valid_votes,
            "rejected_votes": report.rejected_votes,
            "party_results": report.party_results,
            "submitted_at": report.submitted_at.isoformat(),
            "ai_flag": report.ai_flag,
            "flag_reasons": _reasons(report, unit),
            "verification_status": report.verification_status,
        }
        for report, unit in rows
    ]}


@router.get("/{report_id}/sheet")
def get_public_report_sheet(report_id: int, db: Session = Depends(get_db)):
    report = db.get(PublicResultReport, report_id)
    if report is None or report.verification_status in ("held", "rejected"):
        raise HTTPException(404, "Public result report not found.")
    return _sheet_response(report)


@router.get("/{report_id}/review-sheet")
def get_review_sheet(report_id: int, db: Session = Depends(get_db), _=Depends(require_admin)):
    report = db.get(PublicResultReport, report_id)
    if report is None:
        raise HTTPException(404, "Public result report not found.")
    return _sheet_response(report)


@router.post("/{report_id}/review")
def review_held_report(report_id: int, approve: bool = Query(...), db: Session = Depends(get_db), admin=Depends(require_admin)):
    report = db.scalar(select(PublicResultReport).where(PublicResultReport.id == report_id).with_for_update())
    # A sheet already on show can be rejected too, but only a held one waits for approval.
    allowed = ("held",) if approve else ("held", "unverified")
    if report is None or report.verification_status not in allowed:
        raise HTTPException(404, "No held report was found.")
    if approve:
        # An approved sheet goes straight into the totals.
        _add_to_record(db, report, admin)
        _announce(db, db.get(PollingUnit, report.polling_unit_id), getattr(report, "id", None))
    else:
        report.verification_status = "rejected"
    db.commit()
    return {"verification_status": report.verification_status}


def _add_to_record(db: Session, report: PublicResultReport, admin) -> ResultSubmission:
    latest = db.scalar(select(func.max(ResultSubmission.version)).where(
        ResultSubmission.election_id == report.election_id,
        ResultSubmission.polling_unit_id == report.polling_unit_id))
    submission = ResultSubmission(
        election_id=report.election_id, polling_unit_id=report.polling_unit_id, agent_id=admin.id,
        accredited_voters=report.accredited_voters, valid_votes=report.valid_votes,
        rejected_votes=report.rejected_votes, version=(latest or 0) + 1,
        verification_status="verified", is_flagged=False)
    db.add(submission)
    db.flush()
    # A counted sheet keeps the reasons it was flagged for.
    flags = anomalies(report.accredited_voters, report.valid_votes, report.rejected_votes, report.party_results,
                      registered_voters(db.get(PollingUnit, report.polling_unit_id)))
    photo = getattr(report, "ai_flag", None)
    if photo in AI_REASONS:
        flags.insert(0, (photo, "high", AI_REASONS[photo]))
    for flag_type, severity, message in flags:
        db.add(ResultFlag(submission_id=submission.id, flag_type=flag_type, severity=severity, message=message))
    submission.is_flagged = bool(flags)
    for party, votes in report.party_results.items():
        db.add(PartyResult(submission_id=submission.id, party=party.strip().upper(), votes=int(votes)))
    db.add(ResultEvidence(submission_id=submission.id, file_path=report.image_path, image_data=report.image_data))
    db.add(AuditLog(user_id=admin.id, action="COUNT_PUBLIC_RESULT_SHEET", table_name="public_result_reports",
                    record_id=report.id, old_data=None, new_data=None))
    report.verification_status = "counted"
    return submission


@router.post("/{report_id}/count")
def count_public_report(report_id: int, db: Session = Depends(get_db), admin=Depends(require_admin)):
    """An administrator adds a checked public sheet to the result record."""
    report = db.scalar(select(PublicResultReport).where(PublicResultReport.id == report_id).with_for_update())
    if report is None:
        raise HTTPException(404, "Result sheet not found.")
    if report.verification_status != "unverified":
        raise HTTPException(409, "Only an unverified sheet can be counted. It may already be counted, held or rejected.")
    submission = _add_to_record(db, report, admin)
    db.commit()
    return {"submission_id": submission.id}


def _sheet_response(report: PublicResultReport):
    if report.image_data:
        media_type = "image/png" if report.image_path.lower().endswith(".png") else "image/jpeg"
        return Response(content=report.image_data, media_type=media_type)
    # Backward compatibility for older reports stored on local disk.
    path = Path(report.image_path).resolve()
    legacy_upload_dir = Path("uploads/public_result_sheets").resolve()
    if not path.is_relative_to(legacy_upload_dir) or not path.is_file():
        raise HTTPException(404, "Result-sheet image is unavailable.")
    return FileResponse(path, media_type="image/png" if path.suffix.lower() == ".png" else "image/jpeg")
