from pathlib import Path

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
)
from fastapi.responses import FileResponse, Response

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db

from app.models import (
    User,
    Election,
    PollingUnit,
    ResultSubmission,
    PartyResult,
    ResultEvidence,
    ResultFlag,
)

from app.security import get_current_user


router = APIRouter(
    prefix="/api/result-details",
    tags=["Polling Unit Result Details"],
)


# ==========================================
# AUTHENTICATION
# ==========================================

def require_active_user(
    current_user: User = Depends(get_current_user),
):
    if not current_user.is_active:
        raise HTTPException(
            status_code=403,
            detail="Your account is inactive.",
        )

    if current_user.role not in ("admin", "agent"):
        raise HTTPException(
            status_code=403,
            detail="Access restricted.",
        )

    return current_user


# ==========================================
# LIST RESULT SUBMISSIONS
# ==========================================

@router.get("")
def list_result_submissions(
    election_id: int | None = None,
    lga: str | None = None,
    ward: str | None = None,
    polling_unit_id: int | None = None,
    page: int = 1,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_active_user),
):

    query = (
        select(
            ResultSubmission,
            Election,
            PollingUnit,
            User,
        )
        .join(
            Election,
            Election.id == ResultSubmission.election_id,
        )
        .join(
            PollingUnit,
            PollingUnit.id == ResultSubmission.polling_unit_id,
        )
        .join(
            User,
            User.id == ResultSubmission.agent_id,
            isouter=True,
        )
        .where(
            Election.state == "Rivers",
            PollingUnit.state == "Rivers",
        )
    )

    if current_user.role == "agent":
        query = query.where(
            ResultSubmission.agent_id == current_user.id
        )

    if election_id is not None:
        query = query.where(
            ResultSubmission.election_id == election_id
        )

    if lga:
        query = query.where(
            PollingUnit.lga == lga
        )

    if ward:
        query = query.where(PollingUnit.ward == ward)
    if polling_unit_id is not None:
        query = query.where(PollingUnit.id == polling_unit_id)
    page = max(1, page)
    rows = db.execute(
        query.order_by(
            ResultSubmission.submitted_at.desc(),
            ResultSubmission.id.desc(),
        ).limit(200).offset((page - 1) * 200)
    ).all()

    submissions = []

    for submission, election, unit, agent in rows:
        submissions.append(
            {
                "id": submission.id,
                "election": {
                    "id": election.id,
                    "name": election.name,
                },
                "polling_unit": {
                    "id": unit.id,
                    "code": unit.code,
                    "name": unit.name,
                    "lga": unit.lga,
                    "ward": unit.ward,
                },
                "agent": {
                    "id": agent.id if agent else None,
                    "full_name": agent.full_name if agent else "Public submission",
                },
                "submitted_at": submission.submitted_at,
                "version": submission.version,
                "is_flagged": submission.is_flagged,
                "verification_status": submission.verification_status,
            }
        )

    return {
        "state": "Rivers",
        "data_type": "unofficial_agent_submitted",
        "limit": 200,
        "page": page,
        "has_more": len(submissions) == 200,
        "submissions": submissions,
    }


# ==========================================
# TOTALS: STATE, LGA, WARD, POLLING UNIT
# ==========================================

@router.get("/collation")
def collate_results(
    election_id: int,
    lga: str | None = None,
    ward: str | None = None,
    polling_unit_id: int | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_active_user),
):
    if current_user.role != "admin":
        raise HTTPException(403, "Administrator access required")

    where = [PollingUnit.state == "Rivers"]
    if lga:
        where.append(PollingUnit.lga == lga)
    if ward:
        where.append(PollingUnit.ward == ward)
    if polling_unit_id is not None:
        where.append(PollingUnit.id == polling_unit_id)
    units = db.scalars(select(PollingUnit).where(*where).order_by(PollingUnit.lga, PollingUnit.ward, PollingUnit.code)).all()

    # One report per unit: the newest that is not held back, as on the public website.
    submissions = db.scalars(
        select(ResultSubmission)
        .join(PollingUnit, PollingUnit.id == ResultSubmission.polling_unit_id)
        .where(ResultSubmission.election_id == election_id,
               ResultSubmission.verification_status.notin_(("under_review", "rejected")), *where)
        .order_by(ResultSubmission.submitted_at, ResultSubmission.id)
    ).all()
    latest = {item.polling_unit_id: item for item in submissions}
    votes: dict[int, list] = {}
    ids = [item.id for item in latest.values()]
    for start in range(0, len(ids), 500):
        for row in db.scalars(select(PartyResult).where(PartyResult.submission_id.in_(ids[start:start + 500]))):
            votes.setdefault(row.submission_id, []).append(row)

    def tally(group):
        reports = [latest[unit.id] for unit in group if unit.id in latest]
        parties: dict[str, int] = {}
        for report in reports:
            for row in votes.get(report.id, []):
                parties[row.party] = parties.get(row.party, 0) + row.votes

        def total(field):
            # A partial sum would mislead, so one missing figure leaves the total blank.
            values = [getattr(report, field) for report in reports]
            return None if not values or None in values else sum(values)

        return {
            "units": len(group), "reported": len(reports),
            "accredited_voters": total("accredited_voters"), "valid_votes": total("valid_votes"),
            "rejected_votes": total("rejected_votes"),
            "party_results": [{"party": party, "votes": count} for party, count in parties.items()],
        }

    children = []
    if polling_unit_id is None:
        groups: dict = {}
        for unit in units:
            key = unit.id if ward else (unit.ward if lga else unit.lga)
            groups.setdefault(key, []).append(unit)
        for key, group in groups.items():
            summary = tally(group)
            leader = max(summary["party_results"], key=lambda row: row["votes"], default=None)
            tied = leader and sum(row["votes"] == leader["votes"] for row in summary["party_results"]) > 1
            children.append({
                "key": key, "name": group[0].name if ward else key,
                "units": summary["units"], "reported": summary["reported"],
                "leader": None if not leader or not leader["votes"] or tied else leader,
            })

    return {**tally(units), "children": children}


# ==========================================
# GET ONE SUBMISSION
# ==========================================

@router.get("/{submission_id}")
def get_result_submission(
    submission_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_active_user),
):

    row = db.execute(
        select(
            ResultSubmission,
            Election,
            PollingUnit,
            User,
        )
        .join(
            Election,
            Election.id == ResultSubmission.election_id,
        )
        .join(
            PollingUnit,
            PollingUnit.id == ResultSubmission.polling_unit_id,
        )
        .join(
            User,
            User.id == ResultSubmission.agent_id,
            isouter=True,
        )
        .where(
            ResultSubmission.id == submission_id,
            Election.state == "Rivers",
            PollingUnit.state == "Rivers",
        )
    ).first()

    if row is None:
        raise HTTPException(
            status_code=404,
            detail="Result submission not found.",
        )

    submission, election, unit, agent = row

    if (
        current_user.role != "admin"
        and submission.agent_id != current_user.id
    ):
        raise HTTPException(
            status_code=403,
            detail="You cannot access this submission.",
        )

    party_rows = db.scalars(
        select(PartyResult)
        .where(PartyResult.submission_id == submission.id)
        .order_by(PartyResult.party)
    ).all()

    evidence_rows = db.scalars(
        select(ResultEvidence)
        .where(ResultEvidence.submission_id == submission.id)
        .order_by(ResultEvidence.id)
    ).all()

    return {
        "state": "Rivers",
        "data_type": "unofficial_agent_submitted",
        "submission": {
            "id": submission.id,
            "submitted_at": submission.submitted_at,
            "version": submission.version,
            "is_flagged": submission.is_flagged,
            "flags": list(db.scalars(select(ResultFlag.message).where(
                ResultFlag.submission_id == submission.id).order_by(ResultFlag.id))),
            "verification_status": submission.verification_status,

            "election": {
                "id": election.id,
                "name": election.name,
                "election_date": election.election_date,
            },

            "polling_unit": {
                "id": unit.id,
                "code": unit.code,
                "name": unit.name,
                "lga": unit.lga,
                "ward": unit.ward,
            },

            "agent": {
                "id": agent.id if agent else None,
                "full_name": agent.full_name if agent else "Public submission",
                "phone_number": agent.phone_number if agent else None,
            },

            "accredited_voters": submission.accredited_voters,
            "valid_votes": submission.valid_votes,
            "rejected_votes": submission.rejected_votes,

            "party_results": [
                {
                    "party": result.party,
                    "votes": result.votes,
                }
                for result in party_rows
            ],

            "evidence": [
                {
                    "id": evidence.id,
                    "uploaded_at": evidence.uploaded_at,
                    "image_url": (
                        f"/api/result-details/"
                        f"{submission.id}/evidence/{evidence.id}"
                    ),
                }
                for evidence in evidence_rows
            ],
        },
    }


# ==========================================
# VIEW PRIVATE RESULT-SHEET IMAGE
# ==========================================

@router.get("/{submission_id}/evidence/{evidence_id}")
def view_result_evidence(
    submission_id: int,
    evidence_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_active_user),
):

    row = db.execute(
        select(
            ResultSubmission,
            Election,
            PollingUnit,
        )
        .join(
            Election,
            Election.id == ResultSubmission.election_id,
        )
        .join(
            PollingUnit,
            PollingUnit.id == ResultSubmission.polling_unit_id,
        )
        .where(
            ResultSubmission.id == submission_id,
            Election.state == "Rivers",
            PollingUnit.state == "Rivers",
        )
    ).first()

    if row is None:
        raise HTTPException(
            status_code=404,
            detail="Submission not found.",
        )

    submission, election, unit = row

    if (
        current_user.role != "admin"
        and submission.agent_id != current_user.id
    ):
        raise HTTPException(
            status_code=403,
            detail="You cannot access this evidence.",
        )

    evidence = db.scalar(
        select(ResultEvidence).where(
            ResultEvidence.id == evidence_id,
            ResultEvidence.submission_id == submission_id,
        )
    )

    if evidence is None:
        raise HTTPException(
            status_code=404,
            detail="Evidence not found.",
        )

    private_headers = {
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
    }
    if evidence.image_data:
        return Response(
            content=evidence.image_data,
            media_type="image/png" if evidence.file_path.lower().endswith(".png") else "image/jpeg",
            headers=private_headers,
        )

    # Older photos are files in the private evidence directory.
    # Never trust a stored path without checking its location.

    evidence_root = (
        Path(__file__).resolve().parents[2]
        / "uploads"
        / "result_sheets"
    ).resolve()

    stored_path = Path(evidence.file_path)

    if stored_path.is_absolute():
        image_path = stored_path.resolve()
    else:
        image_path = (
            Path(__file__).resolve().parents[2]
            / stored_path
        ).resolve()

    if not image_path.is_relative_to(evidence_root):
        raise HTTPException(
            status_code=403,
            detail="Invalid evidence path.",
        )

    if not image_path.is_file():
        raise HTTPException(
            status_code=404,
            detail="Evidence image is unavailable.",
        )

    # The upload endpoint accepts JPEG and PNG only.
    # Do not use the original user-supplied filename
    # as the download name.

    suffix = image_path.suffix.lower()

    if suffix in (".jpg", ".jpeg"):
        media_type = "image/jpeg"
    elif suffix == ".png":
        media_type = "image/png"
    else:
        raise HTTPException(
            status_code=415,
            detail="Unsupported evidence format.",
        )

    return FileResponse(
        path=str(image_path),
        media_type=media_type,
        headers=private_headers,
    )
