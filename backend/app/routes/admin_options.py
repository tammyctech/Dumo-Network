from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_db

from app.models import (
    AgentAssignment,
    Election,
    PollingUnit,
    PublicResultReport,
    PushDevice,
    ResultSubmission,
    User,
    Ward,
)

from app.security import get_current_user


router = APIRouter(
    prefix="/api/admin",
    tags=["Admin Dropdown Options"],
)


# ==========================================
# ADMIN PERMISSION CHECK
# ==========================================

def require_admin(
    current_user: User = Depends(get_current_user),
):
    if not current_user.is_active:
        raise HTTPException(
            status_code=403,
            detail="Your account is inactive.",
        )

    if current_user.role != "admin":
        raise HTTPException(
            status_code=403,
            detail="Administrator access required.",
        )

    return current_user


# ==========================================
# GET ALL RIVERS STATE ELECTIONS
# ==========================================

@router.get("/elections")
def get_elections(
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    elections = db.scalars(
        select(Election)
        .where(Election.state == "Rivers")
        .order_by(Election.election_date.desc())
    ).all()

    return {
        "state": "Rivers",
        "total": len(elections),
        "elections": [
            {
                "id": election.id,
                "name": election.name,
                "election_date": election.election_date,
                "is_active": election.is_active,
            }
            for election in elections
        ],
    }


# ==========================================
# GET ALL RIVERS STATE POLLING UNITS
# ==========================================

@router.get("/polling-units")
def get_polling_units(
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    polling_units = db.scalars(
        select(PollingUnit)
        .where(PollingUnit.state == "Rivers")
        .order_by(
            PollingUnit.lga,
            PollingUnit.ward,
            PollingUnit.name,
        )
    ).all()
    ward_numbers = {
        (ward.lga.casefold(), ward.name.casefold()): ward.ward_number
        for ward in db.scalars(select(Ward).where(Ward.state == "Rivers")).all()
    }

    return {
        "state": "Rivers",
        "total": len(polling_units),
        "polling_units": [
            {
                "id": unit.id,
                "code": unit.code,
                "name": unit.name,
                "lga": unit.lga,
                "ward": unit.ward,
                "ward_number": ward_numbers.get((unit.lga.casefold(), unit.ward.casefold())),
            }
            for unit in polling_units
        ],
    }


# ==========================================
# GET ALL ACTIVE AGENTS
# ==========================================

@router.get("/agents")
def get_agents(
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    agents = db.scalars(
        select(User)
        .where(
            User.role == "agent",
            User.is_active.is_(True),
        )
        .order_by(User.full_name)
    ).all()

    return {
        "total": len(agents),
        "agents": [
            {
                "id": agent.id,
                "full_name": agent.full_name,
                "email": agent.email,
            }
            for agent in agents
        ],
    }


@router.get("/coverage")
def polling_unit_coverage(
    lga: str | None = None,
    ward: str | None = None,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """Which units have sent a result for the active election, and which have no agent."""
    election = db.scalar(select(Election).where(
        Election.state == "Rivers", Election.is_active.is_(True)).limit(1))
    query = select(PollingUnit).where(PollingUnit.state == "Rivers")
    if lga:
        query = query.where(PollingUnit.lga == lga)
    if ward:
        query = query.where(PollingUnit.ward == ward)
    units = db.scalars(query.order_by(PollingUnit.lga, PollingUnit.ward, PollingUnit.code)).all()
    reported = set(db.scalars(select(ResultSubmission.polling_unit_id).where(
        ResultSubmission.election_id == election.id))) if election else set()
    public = set(db.scalars(select(PublicResultReport.polling_unit_id).where(
        PublicResultReport.election_id == election.id,
        PublicResultReport.verification_status.not_in(["rejected", "held"])))) if election else set()
    # Phones that chose each unit as theirs. Administrators' phones are not counted.
    users = dict(db.execute(
        select(PushDevice.unit_key, func.count()).where(PushDevice.admin_user_id.is_(None))
        .group_by(PushDevice.unit_key)
    ).all())
    agents: dict[int, list[dict]] = {}
    for unit_id, name, phone in db.execute(
        select(AgentAssignment.polling_unit_id, User.full_name, User.phone_number)
        .join(User, User.id == AgentAssignment.agent_id)
        .where(User.role == "agent", User.is_active.is_(True))
    ):
        agents.setdefault(unit_id, []).append({"full_name": name, "phone_number": phone})

    areas: dict[str, dict] = {}
    for unit in units:
        name = unit.ward if lga else unit.lga
        area = areas.setdefault(name, {"name": name, "units": 0, "reported": 0, "public_only": 0, "no_agent": 0, "public_users": 0})
        area["units"] += 1
        area["reported"] += unit.id in reported or unit.id in public
        area["public_only"] += unit.id in public and unit.id not in reported
        area["no_agent"] += unit.id not in agents
        area["public_users"] += users.get(str(unit.id), 0)

    return {
        "election": election.name if election else None,
        "totals": {key: sum(area[key] for area in areas.values()) for key in ("units", "reported", "public_only", "no_agent", "public_users")},
        "areas": [] if lga and ward else list(areas.values()),
        "polling_units": [
            {"id": unit.id, "code": unit.code, "name": unit.name,
             "reported": unit.id in reported or unit.id in public,
             "public_sheet": unit.id in public, "public_users": users.get(str(unit.id), 0), "agents": agents.get(unit.id, [])}
            for unit in units
        ] if lga and ward else [],
    }
