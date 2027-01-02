"""Agents say they are at their polling unit; administrators see who is still missing."""
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import AgentAssignment, AgentCheckIn, Election, PollingUnit, ResultSubmission, User
from ..security import get_current_user
from .nearby_polling_units import distance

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


class Position(BaseModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    accuracy: float = Field(ge=0)


def place(distance_m: int | None, accuracy_m: int | None) -> str:
    """Allow for GPS error, but not so much that a vague fix puts anyone at the unit."""
    if distance_m is None or accuracy_m is None or accuracy_m > 1000:
        return "unknown"
    return "at_unit" if distance_m <= 300 + min(accuracy_m, 300) else "away"


def _answer(row) -> dict:
    return {"checked_in_at": row.created_at, "location": place(row.distance_m, row.accuracy_m), "distance_m": row.distance_m}


@router.get("/agent/check-in")
def read_check_in(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _, election, row = _mine(db, user)
    return _answer(row) if row and _counts(row.created_at, election) else {"checked_in_at": None}


@router.post("/agent/check-in")
def check_in(position: Position | None = None, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    assignment, election, row = _mine(db, user)
    if row is None:
        row = AgentCheckIn(election_id=election.id, agent_id=user.id, polling_unit_id=assignment.polling_unit_id)
        db.add(row)
    row.created_at = datetime.now(timezone.utc)
    row.distance_m = row.accuracy_m = None
    if position:
        unit = db.execute(text("SELECT latitude, longitude FROM polling_unit_coordinates WHERE polling_unit_id=:id"),
                          {"id": assignment.polling_unit_id}).first()
        if unit:
            row.distance_m = round(distance(position.latitude, position.longitude, unit[0], unit[1]))
            row.accuracy_m = round(min(position.accuracy, 100000))
    answer = _answer(row)
    db.commit()
    return answer


@router.get("/admin/not-reporting")
def not_reporting(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    if user.role != "admin":
        raise HTTPException(403, "Administrator access required")
    election = _active(db)
    reported = set(db.scalars(select(ResultSubmission.polling_unit_id).where(
        ResultSubmission.election_id == election.id,
        ResultSubmission.verification_status.notin_(("under_review", "rejected")))))
    checked = {(row.agent_id, row.polling_unit_id): row for row in db.scalars(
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
        **({"location": place(checked[(agent.id, unit.id)].distance_m, checked[(agent.id, unit.id)].accuracy_m),
            "distance_m": checked[(agent.id, unit.id)].distance_m} if (agent.id, unit.id) in checked else {}),
    } for agent, unit in rows if unit.id not in reported]
    return {"election": election.name, "practice": datetime.now(NIGERIA).date() < election.election_date.date(),
            "assigned": len(rows), "checked_in": sum((agent.id, unit.id) in checked for agent, unit in rows),
            "agents": waiting}
