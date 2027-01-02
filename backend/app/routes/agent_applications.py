import os
import secrets
import logging

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, EmailStr, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import (
    AgentApplication,
    AgentApplicationLink,
    AgentAssignment,
    PollingUnit,
    User,
    Ward,
)
from ..security import hash_password, require_admin
from ..services.push_service import push_admins
from ..services.email_service import send_agent_approval_email, send_bulk_system_email
from ..services.sms_service import send_agent_approval_sms
from ..services.organization_service import admin_notification_recipients, email_sender_name, sms_sender_name
from ..services.agent_integrity import active_assignment_count, polling_unit_capacity, validate_assignment
from ..utils.phone import normalize_nigerian_phone
from ..utils.names import normalize_person_name


router = APIRouter(tags=["Agent Applications"])
logger = logging.getLogger(__name__)
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")


class LinkCreate(BaseModel):
    expires_in_days: int = Field(default=30, ge=1, le=180)
    model_config = ConfigDict(extra="forbid")


class ApplicationCreate(BaseModel):
    full_name: str = Field(min_length=2, max_length=150)
    phone_number: str = Field(min_length=7, max_length=30)
    email: EmailStr
    polling_unit_id: int
    model_config = ConfigDict(extra="forbid")


class ReviewRequest(BaseModel):
    notes: str | None = Field(default=None, max_length=1000)
    model_config = ConfigDict(extra="forbid")


def _notify_admins_of_application(db: Session, item: AgentApplication, unit: PollingUnit) -> None:
    push_admins(db, kind="admin_application", title="New Agent Application",
                body=f"{item.full_name} for {unit.name}, {unit.lga}")
    recipients = admin_notification_recipients(db)
    if not recipients:
        return
    body = (
        "A new polling-unit agent application has been submitted.\n\n"
        f"Applicant: {item.full_name}\n"
        f"Phone number: {item.phone_number}\n"
        f"Email address: {item.email}\n"
        f"LGA: {unit.lga}\n"
        f"Ward: {unit.ward}\n"
        f"Polling unit: {unit.code} - {unit.name}\n"
        f"Application status: Pending administrator approval\n"
        f"Application ID: {item.id}\n\n"
        f"Review applications: {FRONTEND_URL}/admin/agent-applications"
    )
    try:
        sent, failed, error = send_bulk_system_email(
            recipients=recipients,
            subject=f"New agent application: {item.full_name}",
            body=body,
            sender_name=email_sender_name(db),
        )
        if error or failed:
            logger.warning(
                "Application %s email notification incomplete: sent=%s failed=%s error=%s",
                item.id, sent, failed, error,
            )
    except Exception:
        logger.exception("Unexpected application notification failure for application %s", item.id)


def _active_link(db: Session, token: str, *, lock: bool = False) -> AgentApplicationLink:
    query = select(AgentApplicationLink).where(AgentApplicationLink.token == token)
    if lock:
        query = query.with_for_update()
    link = db.scalar(query)
    now = datetime.now(timezone.utc)
    if link is None or not link.is_active or link.expires_at <= now:
        raise HTTPException(404, "This application link is invalid, closed, or expired.")
    return link


def _application_row(db: Session, item: AgentApplication) -> dict:
    unit = db.get(PollingUnit, item.polling_unit_id)
    return {
        "id": item.id,
        "full_name": item.full_name,
        "phone_number": item.phone_number,
        "email": item.email,
        "status": item.status,
        "admin_notes": item.admin_notes,
        "created_at": item.created_at,
        "reviewed_at": item.reviewed_at,
        "polling_unit": {
            "id": unit.id,
            "code": unit.code,
            "name": unit.name,
            "lga": unit.lga,
            "ward": unit.ward,
        } if unit else None,
    }


@router.post("/api/admin/agent-application-links", status_code=status.HTTP_201_CREATED)
def create_link(payload: LinkCreate, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    item = AgentApplicationLink(
        token=secrets.token_urlsafe(24),
        created_by=admin.id,
        expires_at=datetime.now(timezone.utc) + timedelta(days=payload.expires_in_days),
    )
    db.add(item)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            503,
            "The application-link database migration is not complete. Run alembic upgrade head.",
        ) from exc
    db.refresh(item)
    return {
        "id": item.id,
        "url": f"{FRONTEND_URL}/apply/agent/{item.token}",
        "is_active": item.is_active,
        "expires_at": item.expires_at,
        "created_at": item.created_at,
        "application_count": 0,
    }


@router.get("/api/admin/agent-application-links")
def list_links(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    items = db.scalars(select(AgentApplicationLink).order_by(AgentApplicationLink.id.desc())).all()
    counts = dict(db.execute(
        select(AgentApplication.link_id, func.count(AgentApplication.id)).group_by(AgentApplication.link_id)
    ).all())
    return [{
        "id": item.id,
        "url": f"{FRONTEND_URL}/apply/agent/{item.token}",
        "is_active": item.is_active,
        "expires_at": item.expires_at,
        "created_at": item.created_at,
        "application_count": counts.get(item.id, 0),
    } for item in items]


@router.patch("/api/admin/agent-application-links/{link_id}/close")
def close_link(link_id: int, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    item = db.get(AgentApplicationLink, link_id)
    if item is None:
        raise HTTPException(404, "Application link not found.")
    item.is_active = False
    db.commit()
    return {"message": "Application link closed."}


@router.get("/api/agent-applications/{token}")
def public_form(token: str, db: Session = Depends(get_db)):
    link = _active_link(db, token)
    lgas = db.scalars(
        select(PollingUnit.lga).where(PollingUnit.state.ilike("Rivers")).distinct().order_by(PollingUnit.lga)
    ).all()
    return {
        "scope": "All current and future Rivers State elections",
        "expires_at": link.expires_at,
        "lgas": lgas,
    }


@router.get("/api/agent-applications/{token}/polling-units")
def public_polling_units(token: str, lga: str = Query(min_length=2, max_length=100), db: Session = Depends(get_db)):
    _active_link(db, token)
    units = db.scalars(
        select(PollingUnit)
        .where(PollingUnit.state.ilike("Rivers"), func.lower(PollingUnit.lga) == lga.strip().lower())
        .order_by(PollingUnit.ward, PollingUnit.code)
    ).all()
    assignment_counts = dict(db.execute(
        select(AgentAssignment.polling_unit_id, func.count(AgentAssignment.id))
        .join(User, User.id == AgentAssignment.agent_id)
        .where(AgentAssignment.polling_unit_id.in_([unit.id for unit in units]), User.is_active.is_(True))
        .group_by(AgentAssignment.polling_unit_id)
    ).all()) if units else {}
    ward_numbers = {
        ward.name.casefold(): ward.ward_number
        for ward in db.scalars(select(Ward).where(
            Ward.state.ilike("Rivers"),
            func.lower(Ward.lga) == lga.strip().lower(),
        )).all()
    }
    return [{
        "id": unit.id,
        "code": unit.code,
        "name": unit.name,
        "ward": unit.ward,
        "ward_number": ward_numbers.get(unit.ward.casefold()),
        "capacity": polling_unit_capacity(unit),
        "assigned_agents": assignment_counts.get(unit.id, 0),
        "taken": assignment_counts.get(unit.id, 0) >= polling_unit_capacity(unit),
    } for unit in units]


@router.post("/api/agent-applications/{token}", status_code=status.HTTP_201_CREATED)
def submit_application(token: str, payload: ApplicationCreate, db: Session = Depends(get_db)):
    link = _active_link(db, token, lock=True)
    unit = db.get(PollingUnit, payload.polling_unit_id)
    if unit is None or unit.state.casefold() != "rivers":
        raise HTTPException(422, "Select a valid Rivers State polling unit.")
    if active_assignment_count(db, unit.id) >= polling_unit_capacity(unit):
        raise HTTPException(409, "This polling unit has already been taken and has reached its maximum number of agents.")
    try:
        phone = normalize_nigerian_phone(payload.phone_number)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    email = str(payload.email).strip().lower()
    existing_user = db.scalar(
        select(User.id).where((User.email == email) | (User.phone_number == phone))
    )
    if existing_user is not None:
        raise HTTPException(
            409,
            "An account already uses this email address or phone number. Sign in or contact an administrator.",
        )
    item = AgentApplication(
        link_id=link.id,
        polling_unit_id=unit.id,
        full_name=normalize_person_name(payload.full_name),
        phone_number=phone,
        email=email,
    )
    db.add(item)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, "This phone number has already applied through this link.") from exc
    db.refresh(item)
    _notify_admins_of_application(db, item, unit)
    return {"message": "Application submitted. An administrator must approve it before you become an agent."}


@router.get("/api/admin/agent-applications")
def list_applications(
    application_status: str | None = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    query = select(AgentApplication).order_by(AgentApplication.id.desc())
    if application_status in {"pending", "approved", "rejected"}:
        query = query.where(AgentApplication.status == application_status)
    return [_application_row(db, item) for item in db.scalars(query).all()]


@router.post("/api/admin/agent-applications/{application_id}/approve")
def approve_application(
    application_id: int,
    payload: ReviewRequest,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    item = db.scalar(select(AgentApplication).where(AgentApplication.id == application_id).with_for_update())
    if item is None:
        raise HTTPException(404, "Application not found.")
    if item.status != "pending":
        raise HTTPException(409, "This application has already been reviewed.")
    link = db.get(AgentApplicationLink, item.link_id)
    if link is None:
        raise HTTPException(409, "The application link no longer exists.")
    unit = db.get(PollingUnit, item.polling_unit_id)
    if unit is None:
        raise HTTPException(409, "The selected polling unit no longer exists.")
    if db.scalar(select(User.id).where((User.email == item.email) | (User.phone_number == item.phone_number))):
        raise HTTPException(409, "An account already uses this email address or phone number.")
    temporary = secrets.token_urlsafe(9)
    agent = User(
        full_name=item.full_name,
        email=item.email,
        phone_number=item.phone_number,
        hashed_password=hash_password(temporary),
        role="agent",
        is_active=True,
        must_change_password=True,
    )
    db.add(agent)
    db.flush()
    validate_assignment(db, agent=agent, unit=unit)
    db.add(AgentAssignment(election_id=None, polling_unit_id=item.polling_unit_id, agent_id=agent.id))
    item.status = "approved"
    item.admin_notes = payload.notes.strip() if payload.notes else None
    item.reviewed_by = admin.id
    item.reviewed_at = datetime.now(timezone.utc)
    item.agent_id = agent.id
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, "The account or polling-unit assignment conflicts with existing data.") from exc
    email_sent, email_error = send_agent_approval_email(
        recipient=item.email,
        full_name=item.full_name,
        phone_number=item.phone_number,
        temporary_password=temporary,
        lga=unit.lga,
        ward=unit.ward,
        polling_unit_code=unit.code,
        polling_unit_name=unit.name,
        sender_name=email_sender_name(db),
    )
    sms_sent, sms_error = send_agent_approval_sms(
        recipient=item.phone_number,
        full_name=item.full_name,
        temporary_password=temporary,
        lga=unit.lga,
        ward=unit.ward,
        polling_unit_code=unit.code,
        polling_unit_name=unit.name,
        sender_name=sms_sender_name(db),
    )
    return {
        "message": "Application approved. The agent can log in with their phone number and the temporary password.",
        "temporary_password": temporary,
        "email_sent": email_sent,
        "email_error": email_error,
        "sms_sent": sms_sent,
        "sms_error": sms_error,
    }


@router.post("/api/admin/agent-applications/{application_id}/reject")
def reject_application(
    application_id: int,
    payload: ReviewRequest,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    item = db.scalar(select(AgentApplication).where(AgentApplication.id == application_id).with_for_update())
    if item is None:
        raise HTTPException(404, "Application not found.")
    if item.status != "pending":
        raise HTTPException(409, "This application has already been reviewed.")
    item.status = "rejected"
    item.admin_notes = payload.notes.strip() if payload.notes else None
    item.reviewed_by = admin.id
    item.reviewed_at = datetime.now(timezone.utc)
    db.commit()
    return {"message": "Application rejected."}
