from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import inspect, select, func
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import (
    User,
    Election,
    PollingUnit,
    AgentAssignment,
    ResultSubmission,
    PartyResult,
    ResultFlag,
    Incident,
)
from app.scope import user_lgas
from app.security import get_current_user


router = APIRouter(
    prefix="/api/dashboard",
    tags=["Dashboard Statistics"],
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

    return current_user


# ==========================================
# LIVE DASHBOARD STATISTICS
# ==========================================

@router.get("/statistics")
def dashboard_statistics(
    election_id: int | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_active_user),
):

    # Administrators see the whole state; everyone else only their own LGA.
    lgas = user_lgas(db, current_user)
    in_scope = [PollingUnit.state == "Rivers"]
    if lgas is not None:
        in_scope.append(PollingUnit.lga.in_(lgas))

    # --------------------------------------
    # POLLING UNITS IN SCOPE
    # --------------------------------------

    total_polling_units = db.scalar(
        select(func.count(PollingUnit.id)).where(*in_scope)
    ) or 0

    assigned_polling_units = db.scalar(
        select(func.count(func.distinct(AgentAssignment.polling_unit_id)))
        .join(PollingUnit, PollingUnit.id == AgentAssignment.polling_unit_id)
        .join(User, User.id == AgentAssignment.agent_id)
        .where(
            *in_scope,
            User.role == "agent",
        )
    ) or 0
    unassigned_polling_units = max(0, total_polling_units - assigned_polling_units)
    assignment_coverage_percent = (
        round(assigned_polling_units / total_polling_units * 100, 2)
        if total_polling_units > 0
        else None
    )

    lga_unit_rows = db.execute(
        select(PollingUnit.lga, func.count(PollingUnit.id))
        .where(*in_scope)
        .group_by(PollingUnit.lga)
        .order_by(PollingUnit.lga)
    ).all()
    lga_assignment_rows = db.execute(
        select(
            PollingUnit.lga,
            func.count(func.distinct(AgentAssignment.polling_unit_id)),
        )
        .select_from(AgentAssignment)
        .join(PollingUnit, PollingUnit.id == AgentAssignment.polling_unit_id)
        .join(User, User.id == AgentAssignment.agent_id)
        .where(*in_scope, User.role == "agent")
        .group_by(PollingUnit.lga)
    ).all()
    assigned_by_lga = dict(lga_assignment_rows)
    lga_agent_coverage = [
        {
            "lga": lga,
            "total_polling_units": total,
            "assigned_polling_units": assigned_by_lga.get(lga, 0),
            "unassigned_polling_units": max(0, total - assigned_by_lga.get(lga, 0)),
        }
        for lga, total in lga_unit_rows
    ]

    # --------------------------------------
    # ELECTION SELECTION
    # --------------------------------------

    # Use the administrator-selected active election, falling back to the
    # most recently created Rivers election for pre-migration databases.

    if election_id is None:
        election = db.scalar(
            select(Election)
            .where(Election.state == "Rivers")
            .order_by(Election.is_active.desc(), Election.id.desc())
            .limit(1)
        )
    else:
        election = db.scalar(
            select(Election).where(
                Election.id == election_id,
                Election.state == "Rivers",
            )
        )

        if election is None:
            raise HTTPException(
                status_code=404,
                detail="Rivers State election not found.",
            )

    # --------------------------------------
    # NO ELECTION CREATED YET
    # --------------------------------------

    if election is None:
        return {
            "state": "Rivers",
            "data_type": "unofficial_agent_submitted",
            "scope_lgas": lgas,
            "election": None,
            "total_polling_units": total_polling_units,
            "assigned_polling_units": assigned_polling_units,
            "unassigned_polling_units": unassigned_polling_units,
            "assignment_coverage_percent": assignment_coverage_percent,
            "lga_agent_coverage": lga_agent_coverage,
            "submitted_polling_units": 0,
            "missing_assigned_polling_units": 0,
            "submission_coverage_percent": None,
            "accredited_voters": None,
            "valid_votes": None,
            "rejected_votes": None,
            "verification_summary": None,
            "active_flags": None,
            "open_incidents": None,
            "party_totals": [],
            "lga_progress": [],
            "recent_submissions": [],
            "message": "No election has been created yet.",
        }

    # --------------------------------------
    # SUBMITTED POLLING UNITS
    # --------------------------------------

    submitted_polling_units = db.scalar(
        select(
            func.count(
                func.distinct(
                    ResultSubmission.polling_unit_id
                )
            )
        )
        .join(
            PollingUnit,
            PollingUnit.id == ResultSubmission.polling_unit_id,
        )
        .where(
            ResultSubmission.election_id == election.id,
            *in_scope,
        )
    ) or 0

    missing_assigned_polling_units = db.scalar(
        select(
            func.count(
                func.distinct(AgentAssignment.polling_unit_id)
            )
        )
        .select_from(AgentAssignment)
        .join(
            PollingUnit,
            PollingUnit.id == AgentAssignment.polling_unit_id,
        )
        .join(
            User,
            User.id == AgentAssignment.agent_id,
        )
        .outerjoin(
            ResultSubmission,
            (ResultSubmission.polling_unit_id == AgentAssignment.polling_unit_id)
            & (ResultSubmission.election_id == election.id),
        )
        .where(
            *in_scope,
            User.role == "agent",
            ResultSubmission.id.is_(None),
        )
    ) or 0

    # --------------------------------------
    # SUBMISSION COVERAGE
    # --------------------------------------

    coverage = (
        round(
            submitted_polling_units
            / total_polling_units
            * 100,
            2,
        )
        if total_polling_units > 0
        else None
    )

    # --------------------------------------
    # VOTE STATISTICS
    # --------------------------------------

    vote_totals = db.execute(
        select(
            func.sum(ResultSubmission.accredited_voters),
            func.sum(ResultSubmission.valid_votes),
            func.sum(ResultSubmission.rejected_votes),
        )
        .join(
            PollingUnit,
            PollingUnit.id == ResultSubmission.polling_unit_id,
        )
        .where(
            ResultSubmission.election_id == election.id,
            *in_scope,
        )
    ).one()

    accredited_voters = vote_totals[0]
    valid_votes = vote_totals[1]
    rejected_votes = vote_totals[2]

    # Keep the core dashboard available while an Alembic deployment is in
    # progress, but distinguish unavailable workflow metrics from real zeroes.
    schema = inspect(db.get_bind())
    table_names = set(schema.get_table_names())
    submission_columns = {
        column["name"] for column in schema.get_columns("result_submissions")
    }

    verification_summary = None
    if "verification_status" in submission_columns:
        verification_summary = {}
        verification_rows = db.execute(
            select(
                ResultSubmission.verification_status,
                func.count(ResultSubmission.id),
            )
            .join(
                PollingUnit,
                PollingUnit.id == ResultSubmission.polling_unit_id,
            )
            .where(ResultSubmission.election_id == election.id, *in_scope)
            .group_by(ResultSubmission.verification_status)
        ).all()
        verification_summary = {
            status: count for status, count in verification_rows
        }

    active_flags = None
    if "result_flags" in table_names:
        active_flags = db.scalar(
            select(func.count(ResultFlag.id))
            .join(
                ResultSubmission,
                ResultSubmission.id == ResultFlag.submission_id,
            )
            .join(
                PollingUnit,
                PollingUnit.id == ResultSubmission.polling_unit_id,
            )
            .where(
                ResultSubmission.election_id == election.id,
                ResultFlag.resolved_at.is_(None),
                *in_scope,
            )
        ) or 0

    open_incidents = None
    if "incidents" in table_names:
        incident_query = select(func.count(Incident.id)).where(
            Incident.election_id == election.id,
            Incident.status.in_(("open", "investigating")),
        )
        if lgas is not None:
            incident_query = incident_query.join(
                PollingUnit, PollingUnit.id == Incident.polling_unit_id
            ).where(*in_scope)
        open_incidents = db.scalar(incident_query) or 0

    # --------------------------------------
    # PARTY VOTE TOTALS
    # --------------------------------------

    party_rows = db.execute(
        select(
            PartyResult.party,
            func.sum(PartyResult.votes).label("votes"),
        )
        .join(
            ResultSubmission,
            PartyResult.submission_id == ResultSubmission.id,
        )
        .join(
            PollingUnit,
            PollingUnit.id == ResultSubmission.polling_unit_id,
        )
        .where(
            ResultSubmission.election_id == election.id,
            *in_scope,
        )
        .group_by(PartyResult.party)
        .order_by(func.sum(PartyResult.votes).desc())
    ).all()

    party_totals = [
        {
            "party": party,
            "votes": int(votes),
        }
        for party, votes in party_rows
    ]

    # --------------------------------------
    # LGA PROGRESS
    # --------------------------------------

    lga_rows = db.execute(
        select(
            PollingUnit.lga,
            func.count(PollingUnit.id).label("total_units"),
        )
        .where(*in_scope)
        .group_by(PollingUnit.lga)
        .order_by(PollingUnit.lga)
    ).all()

    submitted_lga_rows = db.execute(
        select(
            PollingUnit.lga,
            func.count(
                func.distinct(
                    ResultSubmission.polling_unit_id
                )
            ).label("submitted_units"),
        )
        .join(
            ResultSubmission,
            ResultSubmission.polling_unit_id == PollingUnit.id,
        )
        .where(
            ResultSubmission.election_id == election.id,
            *in_scope,
        )
        .group_by(PollingUnit.lga)
    ).all()

    submitted_by_lga = {
        lga: count
        for lga, count in submitted_lga_rows
    }

    lga_progress = []

    for lga, total in lga_rows:
        submitted = submitted_by_lga.get(lga, 0)

        percentage = (
            round(submitted / total * 100, 2)
            if total > 0
            else None
        )

        lga_progress.append(
            {
                "lga": lga,
                "total_polling_units": total,
                "submitted_polling_units": submitted,
                "coverage_percent": percentage,
            }
        )

    recent_submission_rows = db.execute(
        select(
            ResultSubmission.id,
            ResultSubmission.submitted_at,
            PollingUnit.lga,
            PollingUnit.ward,
            PollingUnit.name,
            PollingUnit.code,
        )
        .join(
            PollingUnit,
            PollingUnit.id == ResultSubmission.polling_unit_id,
        )
        .where(
            ResultSubmission.election_id == election.id,
            *in_scope,
        )
        .order_by(
            ResultSubmission.submitted_at.desc(),
            ResultSubmission.id.desc(),
        )
        .limit(8)
    ).all()

    recent_submissions = [
        {
            "id": submission_id,
            "submitted_at": submitted_at,
            "lga": lga,
            "ward": ward,
            "polling_unit_name": name,
            "polling_unit_code": code,
        }
        for submission_id, submitted_at, lga, ward, name, code
        in recent_submission_rows
    ]

    # --------------------------------------
    # RESPONSE
    # --------------------------------------

    return {
        "state": "Rivers",
        "data_type": "unofficial_agent_submitted",
        "scope_lgas": lgas,
        "election": {
            "id": election.id,
            "name": election.name,
            "election_date": election.election_date,
        },
        "total_polling_units": total_polling_units,
        "assigned_polling_units": assigned_polling_units,
        "unassigned_polling_units": unassigned_polling_units,
        "assignment_coverage_percent": assignment_coverage_percent,
        "lga_agent_coverage": lga_agent_coverage,
        "submitted_polling_units": submitted_polling_units,
        "missing_assigned_polling_units": missing_assigned_polling_units,
        "submission_coverage_percent": coverage,
        "accredited_voters": accredited_voters,
        "valid_votes": valid_votes,
        "rejected_votes": rejected_votes,
        "verification_summary": verification_summary,
        "active_flags": active_flags,
        "open_incidents": open_incidents,
        "recent_submissions": recent_submissions,
        "party_totals": party_totals,
        "lga_progress": lga_progress,
    }
