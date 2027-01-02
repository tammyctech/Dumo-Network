import logging
from pathlib import Path
from uuid import uuid4

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    UploadFile,
    status,
)
from fastapi.concurrency import run_in_threadpool
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import (
    User,
    ResultSubmission,
    ResultEvidence,
    AgentAssignment,
    Election,
    PollingUnit,
    PublicResultReport,
    ResultFlag,
)
from ..security import get_current_user
from ..services.photo_screening import screen_photo
from ..services.push_service import push_admins
from ..services.result_flags import AI_REASONS
from ..services.sheet_check import looks_like_sheet
from .public_result_reports import DUPLICATE_MESSAGE, _clean_image, _copy_at_unit, _pixel_hash


logger = logging.getLogger(__name__)
router = APIRouter(
    prefix="/api/results",
    tags=["Result Sheet Uploads"],
)

MAX_FILE_SIZE = 5 * 1024 * 1024

ALLOWED_IMAGE_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
}


def _has_photo(db: Session, submission_id: int) -> bool:
    rows = db.execute(
        select(ResultEvidence.file_path, ResultEvidence.image_data.is_not(None))
        .where(ResultEvidence.submission_id == submission_id)
    ).all()
    # A path without stored bytes only counts while the old file still exists.
    return any(stored or Path(path).is_file() for path, stored in rows)


@router.get("/missing-photos")
def submissions_missing_photos(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """The signed-in user's own results that have no viewable sheet photo."""
    if not current_user.is_active:
        raise HTTPException(status_code=403, detail="Your account is inactive.")
    query = (
        select(ResultSubmission, Election, PollingUnit)
        .join(Election, Election.id == ResultSubmission.election_id)
        .join(PollingUnit, PollingUnit.id == ResultSubmission.polling_unit_id)
        .where(ResultSubmission.agent_id == current_user.id)
        .order_by(ResultSubmission.id.desc())
    )
    if current_user.role == "agent":
        query = query.join(
            AgentAssignment,
            (AgentAssignment.polling_unit_id == PollingUnit.id)
            & (AgentAssignment.agent_id == current_user.id),
        ).distinct()
    return {"submissions": [
        {
            "submission_id": submission.id,
            "election": election.name,
            "polling_unit_code": unit.code,
            "polling_unit_name": unit.name,
        }
        for submission, election, unit in db.execute(query).all()
        if not _has_photo(db, submission.id)
    ][:50]}


async def _read_photo(file: UploadFile) -> tuple[bytes, str]:
    """Check an uploaded sheet photo and return it as it will be stored."""
    # Check the declared image type.
    if file.content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(
            status_code=400,
            detail="Only JPEG and PNG images are allowed.",
        )

    # Read at most the maximum size plus one byte.
    content = await file.read(MAX_FILE_SIZE + 1)

    if not content:
        raise HTTPException(
            status_code=400,
            detail="The uploaded file is empty.",
        )

    if len(content) > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=413,
            detail="Image must not exceed 5 MB.",
        )

    # Check the actual file signature.
    if file.content_type == "image/jpeg":
        valid_signature = content.startswith(b"\xff\xd8\xff")
    else:
        valid_signature = content.startswith(b"\x89PNG\r\n\x1a\n")

    if not valid_signature:
        raise HTTPException(
            status_code=400,
            detail="File contents do not match the selected image type.",
        )

    # Decode the image to reject malformed image data.
    try:
        from io import BytesIO
        from PIL import Image

        with Image.open(BytesIO(content)) as image:
            image.verify()

    except Exception:
        raise HTTPException(
            status_code=400,
            detail="The uploaded image is invalid or corrupted.",
        )

    # Re-encode to drop camera location data.
    extension = ALLOWED_IMAGE_TYPES[file.content_type]
    clean = _clean_image(content, extension)
    return clean, extension


def _photo_used(db: Session, clean: bytes) -> bool:
    """Whether this exact picture is already on a result or a public sheet."""
    return bool(
        db.scalar(select(ResultEvidence.id).where(ResultEvidence.image_data == clean).limit(1))
        or db.scalar(select(PublicResultReport.id).where(
            PublicResultReport.image_hash == _pixel_hash(clean),
            PublicResultReport.verification_status != "rejected").limit(1))
    )


async def _flag_doubtful_photo(db: Session, submission: ResultSubmission, clean: bytes) -> None:
    """Flag a signed-in upload whose photo is not believable, and tell the administrators. Never blocks it."""
    try:
        flag = await run_in_threadpool(screen_photo, clean)
        if flag in (None, "none", "not_checked") and await run_in_threadpool(looks_like_sheet, clean) is False:
            flag = "not_a_result_sheet"
        if flag not in AI_REASONS:
            return
        db.add(ResultFlag(submission_id=submission.id, flag_type=flag, severity="high", message=AI_REASONS[flag]))
        submission.is_flagged = True
        db.commit()
        unit = db.get(PollingUnit, submission.polling_unit_id)
        push_admins(db, kind="admin_result", title="Flagged Result Upload",
                    body=f"{unit.code} - {unit.name}, {unit.lga}. Why: {AI_REASONS[flag]}")
    except Exception:
        db.rollback()
        logger.exception("Could not check the result-sheet photo")


@router.post("/check-photo")
async def check_result_photo(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    election_id: int | None = Form(None),
    polling_unit_id: int | None = Form(None),
):
    """Asked before the figures are sent, so a repeated sheet saves nothing."""
    if not current_user.is_active or current_user.role not in {"agent", "admin"}:
        raise HTTPException(status_code=403, detail="Active agent or administrator access required.")
    clean, _ = await _read_photo(file)
    # A direct call, as in tests, leaves the unused form defaults in place.
    unit_known = isinstance(election_id, int) and isinstance(polling_unit_id, int)
    if _photo_used(db, clean) or (unit_known and _copy_at_unit(db, clean, election_id, polling_unit_id)):
        raise HTTPException(409, DUPLICATE_MESSAGE)
    return {"ok": True}


@router.post(
    "/{submission_id}/upload",
    status_code=status.HTTP_201_CREATED,
)
async def upload_result_sheet(
    submission_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):

    # 1. Require an active account.
    if not current_user.is_active:
        raise HTTPException(
            status_code=403,
            detail="Your account is inactive.",
        )

    # 2. Find the submitted result.
    submission = db.get(
        ResultSubmission,
        submission_id,
    )

    if submission is None:
        raise HTTPException(
            status_code=404,
            detail="Result submission not found.",
        )

    # 3. Confirm the logged-in agent owns the submission.
    if submission.agent_id != current_user.id:
        raise HTTPException(
            status_code=403,
            detail="You cannot upload evidence for this submission.",
        )

    # 4. Agent-owned submissions still require the permanent assignment.
    # Administrators can upload evidence for results they submitted themselves.
    if current_user.role == "agent":
        assignment = db.query(AgentAssignment).filter(
            AgentAssignment.agent_id == current_user.id,
            AgentAssignment.polling_unit_id == submission.polling_unit_id,
        ).first()
        if assignment is None:
            raise HTTPException(
                status_code=403,
                detail="You are not assigned to this polling unit.",
            )
    elif current_user.role != "admin":
        raise HTTPException(
            status_code=403,
            detail="Only agents and administrators can upload result evidence.",
        )

    # 5. Restrict uploads to Rivers State elections.
    election = db.get(
        Election,
        submission.election_id,
    )

    polling_unit = db.get(
        PollingUnit,
        submission.polling_unit_id,
    )

    if (
        election is None
        or polling_unit is None
        or (election.state or "").strip().lower() != "rivers"
        or (polling_unit.state or "").strip().lower() != "rivers"
    ):
        raise HTTPException(
            status_code=403,
            detail="Only Rivers State results are supported.",
        )

    clean, extension = await _read_photo(file)

    # A retry after a lost reply gets the photo already saved. Any other repeat is refused.
    saved_id = db.scalar(select(ResultEvidence.id).where(
        ResultEvidence.submission_id == submission.id, ResultEvidence.image_data == clean).limit(1))
    if saved_id is None and (_photo_used(db, clean) or _copy_at_unit(
            db, clean, submission.election_id, submission.polling_unit_id, submission.id)):
        raise HTTPException(409, DUPLICATE_MESSAGE)
    if saved_id is not None:
        return {
            "message": "This photo is already saved with this result.",
            "evidence_id": saved_id,
            "submission_id": submission.id,
            "data_type": "unofficial_agent_submitted",
        }

    # 11. Keep the photo in the database so restarts and redeploys keep it.
    try:
        evidence = ResultEvidence(
            submission_id=submission.id,
            file_path=f"{uuid4().hex}{extension}",
            image_data=clean,
        )

        db.add(evidence)
        db.commit()
        db.refresh(evidence)

    except Exception:
        db.rollback()

        raise HTTPException(
            status_code=500,
            detail="Could not save the result-sheet image.",
        )

    finally:
        await file.close()

    await _flag_doubtful_photo(db, submission, clean)

    return {
        "message": "Result-sheet image uploaded successfully.",
        "evidence_id": evidence.id,
        "submission_id": submission.id,
        "data_type": "unofficial_agent_submitted",
    }
