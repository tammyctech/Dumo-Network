import json
import logging
from io import BytesIO
from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse, Response
from PIL import Image, ImageOps
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Election, PollingUnit, PublicResultReport
from ..political_parties import REGISTERED_PARTY_ACRONYMS, REGISTERED_POLITICAL_PARTIES
from .irev_comparisons import _read_image
from .ec8a_vision import configured, scan_ec8a, VisionUnavailable

router = APIRouter(prefix="/api/public-result-reports", tags=["Public Result Sheet Reports"])
logger = logging.getLogger(__name__)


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


@router.get("/options")
def public_options(db: Session = Depends(get_db)):
    elections = db.scalars(
        select(Election).where(Election.is_active.is_(True), Election.state.ilike("rivers"))
        .order_by(Election.election_date.desc(), Election.id.desc())
    ).all()
    units = db.execute(
        select(PollingUnit.id, PollingUnit.code, PollingUnit.name, PollingUnit.lga, PollingUnit.ward)
        .where(PollingUnit.state.ilike("rivers"))
        .order_by(PollingUnit.lga, PollingUnit.ward, PollingUnit.code)
    ).all()
    return {
        "elections": [{"id": election.id, "name": election.name} for election in elections],
        "polling_units": [
            {"id": row.id, "code": row.code, "name": row.name, "lga": row.lga, "ward": row.ward}
            for row in units
        ],
        "parties": [{"acronym": acronym, "name": name} for acronym, name in REGISTERED_POLITICAL_PARTIES],
    }


def _scan_public_sheet(content: bytes, extension: str) -> dict:
    return scan_ec8a(content)


# Process-local jobs: deployments/restarts may discard pending scans.
_scan_jobs: dict[str, dict] = {}

def _run_scan_job(job_id: str, content: bytes, extension: str):
    try:
        result = _scan_public_sheet(content, extension)
        _scan_jobs[job_id] = {"status": "complete", "result": result}
    except Exception as exc:
        logger.warning("Public sheet AI scan failed: %s", exc)
        _scan_jobs[job_id] = {"status": "failed", "message": str(exc) if isinstance(exc, (VisionUnavailable, ValueError)) else "AI scanning failed. You can enter figures manually."}

@router.post("/ocr", status_code=202)
async def scan_result_sheet(background: BackgroundTasks, file: UploadFile = File(...)):
    try:
        if not configured():
            raise HTTPException(503, "AI scanner is not configured. You can enter figures manually.")
        content, extension = _read_image(file, max_size=25 * 1024 * 1024)
        if len(_scan_jobs) >= 100:
            finished = next((key for key, value in _scan_jobs.items() if value["status"] != "pending"), None)
            if finished:
                _scan_jobs.pop(finished, None)
            else:
                raise HTTPException(503, "Scanner is busy. Please retry.")
        job_id = uuid4().hex
        _scan_jobs[job_id] = {"status": "pending"}
        background.add_task(_run_scan_job, job_id, content, extension)
        return {"job_id": job_id, "status": "pending"}
    finally:
        await file.close()

@router.get("/ocr/{job_id}")
def scan_status(job_id: str):
    job = _scan_jobs.get(job_id)
    if job is None:
        raise HTTPException(404, "Scan expired or server restarted. Please retry.")
    return job


@router.post("", status_code=201)
async def submit_public_report(
    election_id: int = Form(..., gt=0),
    polling_unit_id: int = Form(..., gt=0),
    accredited_voters: int = Form(..., ge=0),
    valid_votes: int = Form(..., ge=0),
    rejected_votes: int = Form(..., ge=0),
    party_results: str = Form(...),
    file: UploadFile = File(...),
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

    content, extension = _read_image(file, max_size=25 * 1024 * 1024)
    clean = _clean_image(content, extension)
    filename = f"{uuid4().hex}{extension}"
    try:
        report = PublicResultReport(
            election_id=election.id,
            polling_unit_id=unit.id,
            image_path=filename,
            image_data=clean,
            accredited_voters=accredited_voters,
            valid_votes=valid_votes,
            rejected_votes=rejected_votes,
            party_results=normalized,
        )
        db.add(report)
        db.commit()
        db.refresh(report)
        return {
            "id": report.id,
            "verification_status": report.verification_status,
            "submitted_at": report.submitted_at.isoformat(),
            "message": "Result sheet received. Figures are public and remain unverified until independently reviewed.",
        }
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


@router.get("/{report_id}/sheet")
def get_public_report_sheet(report_id: int, db: Session = Depends(get_db)):
    report = db.get(PublicResultReport, report_id)
    if report is None:
        raise HTTPException(404, "Public result report not found.")
    if report.image_data:
        media_type = "image/png" if report.image_path.lower().endswith(".png") else "image/jpeg"
        return Response(content=report.image_data, media_type=media_type)
    # Backward compatibility for older reports stored on local disk.
    path = Path(report.image_path).resolve()
    legacy_upload_dir = Path("uploads/public_result_sheets").resolve()
    if not path.is_relative_to(legacy_upload_dir) or not path.is_file():
        raise HTTPException(404, "Result-sheet image is unavailable.")
    return FileResponse(path, media_type="image/png" if path.suffix.lower() == ".png" else "image/jpeg")
