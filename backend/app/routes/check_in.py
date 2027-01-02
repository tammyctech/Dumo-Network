"""Agents say they are at their polling unit; administrators see who is still missing."""
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import AgentAssignment, AgentCheckIn, Election, PollingUnit, ResultSubmission, User
from ..security import get_current_user

router = APIRouter(prefix="/api", tags=["check-in"])
NIGERIA = timezone(timedelta(hours=1))


def _active(db: Session) -> Election:
    election = db.scalar(select(Election).where(Election.is_active.is_(True)).limit(1))
    if election is None:
        raise HTTPException(409, "No election is active.")
    return election


def _counts(made: datetime, election: Election) -> bool:
    """From polling day on, check-ins made earlier (practice ones) no longer count."""
    day = election.election_date.date()
    if datetime.now(NIGERIA).date() < day:
        return True
    made = made if made.tzinfo else made.replace(tzinfo=timezone.utc)
    return made.astimezone(NIGERIA).date() >= day


def _mine(db: Session, user: User):
    if user.role != "agent":
        raise HTTPException(403, "Agent access required")
    assignment = db.scalar(select(AgentAssignment).where(AgentAssignment.agent_id == user.id))
    if assignment is None:
        raise HTTPException(404, "You have no assigned polling unit.")
    election = _active(db)
    row = db.scalar(select(AgentCheckIn).where(
        AgentCheckIn.election_id == election.id, AgentCheckIn.agent_id == user.id,
        AgentCheckIn.polling_unit_id == assignment.polling_unit_id))
    return assignment, election, row


@router.get("/agent/check-in")
def read_check_in(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _, election, row = _mine(db, user)
    return {"checked_in_at": row.created_at if row and _counts(row.created_at, election) else None}


@router.post("/agent/check-in")
def check_in(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    assignment, election, row = _mine(db, user)
    now = datetime.now(timezone.utc)
    if row is None:
        db.add(AgentCheckIn(election_id=election.id, agent_id=user.id,
                            polling_unit_id=assignment.polling_unit_id, created_at=now))
    elif not _counts(row.created_at, election):
        row.created_at = now
    else:
        return {"checked_in_at": row.created_at}
    db.commit()
    return {"checked_in_at": now}


@router.get("/admin/not-reporting")
def not_reporting(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    if user.role != "admin":
        raise HTTPException(403, "Administrator access required")
    election = _active(db)
    reported = set(db.scalars(select(ResultSubmission.polling_unit_id).where(
        ResultSubmission.election_id == election.id,
        ResultSubmission.verification_status.notin_(("under_review", "rejected")))))
    checked = {(row.agent_id, row.polling_unit_id) for row in db.scalars(
        select(AgentCheckIn).where(AgentCheckIn.election_id == election.id)) if _counts(row.created_at, election)}
    rows = db.execute(
        select(User, PollingUnit).join(AgentAssignment, AgentAssignment.agent_id == User.id)
        .join(PollingUnit, PollingUnit.id == AgentAssignment.polling_unit_id)
        .where(User.is_active.is_(True), User.role == "agent")
        .order_by(PollingUnit.lga, PollingUnit.ward, PollingUnit.name)).all()
    waiting = [{
        "agent_id": agent.id, "name": agent.full_name, "phone": agent.phone_number or "",
        "unit": unit.name, "code": unit.code, "lga": unit.lga, "ward": unit.ward,
        "checked_in": (agent.id, unit.id) in checked,
    } for agent, unit in rows if unit.id not in reported]
    return {"election": election.name, "practice": datetime.now(NIGERIA).date() < election.election_date.date(),
            "assigned": len(rows), "checked_in": sum((agent.id, unit.id) in checked for agent, unit in rows),
            "agents": waiting}
