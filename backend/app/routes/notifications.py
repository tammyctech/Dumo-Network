from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import delete, or_, select, text
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import PushDevice, User
from ..security import get_current_user, require_admin
from ..services.push_service import deliver, queue_push

router = APIRouter(prefix="/api/notifications", tags=["In-app notifications"])


class NotificationCreate(BaseModel):
    title: str = Field(min_length=2, max_length=120)
    body: str = Field(min_length=2, max_length=2000)
    kind: str = Field(default="announcement", max_length=40)
    url: str = Field(default="", max_length=500)
    scope: str = Field(default="everyone", pattern="^(everyone|lga|ward|unit)$")
    polling_unit_id: int | None = None


class MarkRead(BaseModel):
    device_id: str = Field(min_length=8, max_length=80)
    notification_ids: list[int] = Field(default_factory=list, max_length=200)


def create_notification_event(
    db: Session, *, title: str, body: str, kind: str,
    scope: str = "everyone", scope_key: str = "everyone",
    url: str = "", created_by: int | None = None,
    push: bool = True, exclude_device: str = "",
) -> int:
    result = db.execute(text("""
        INSERT INTO notification_events (title, body, kind, url, scope, scope_key, created_by, created_at)
        VALUES (:title, :body, :kind, :url, :scope, :scope_key, :created_by, :created_at)
        RETURNING id
    """), {
        "title": title[:120], "body": body[:2000], "kind": kind[:40],
        "url": url[:500], "scope": scope, "scope_key": scope_key,
        "created_by": created_by, "created_at": datetime.now(timezone.utc),
    })
    if push:
        queue_push(db, title=title, body=body, kind=kind, scope=scope, scope_key=scope_key,
                   url=url, exclude_device=exclude_device)
    return int(result.scalar_one())


def _scope_keys(db: Session, polling_unit_id: int | None) -> dict[str, str]:
    if not polling_unit_id:
        return {}
    unit = db.execute(text("""
        SELECT id, lga, ward FROM polling_units
        WHERE id=:id AND lower(state)='rivers'
    """), {"id": polling_unit_id}).mappings().first()
    if not unit:
        raise HTTPException(404, "Polling unit not found.")
    return {
        "unit": str(unit["id"]),
        "ward": f'{unit["lga"]}::{unit["ward"]}',
        "lga": str(unit["lga"]),
    }


@router.get("")
def list_notifications(
    device_id: str = Query(..., min_length=8, max_length=80),
    polling_unit_id: int | None = None,
    limit: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
):
    keys = _scope_keys(db, polling_unit_id)
    rows = db.execute(text("""
        SELECT n.id, n.title, n.body, n.kind, n.url, n.scope, n.created_at,
               (r.id IS NOT NULL) AS is_read
        FROM notification_events n
        LEFT JOIN notification_reads r
          ON r.event_id=n.id AND r.device_id=:device
        WHERE n.scope='everyone'
           OR (n.scope='unit' AND n.scope_key=:unit_key)
           OR (n.scope='ward' AND n.scope_key=:ward_key)
           OR (n.scope='lga' AND n.scope_key=:lga_key)
        ORDER BY n.created_at DESC, n.id DESC
        LIMIT :limit
    """), {
        "device": device_id, "unit_key": keys.get("unit", ""),
        "ward_key": keys.get("ward", ""), "lga_key": keys.get("lga", ""),
        "limit": limit,
    }).mappings().all()
    items = [{
        **dict(row),
        "created_at": row["created_at"].isoformat(),
    } for row in rows]
    return {"notifications": items, "unread_count": sum(not item["is_read"] for item in items)}


@router.post("/read")
def mark_notifications_read(payload: MarkRead, db: Session = Depends(get_db)):
    if not payload.notification_ids:
        return {"marked_read": 0}
    result = db.execute(text("""
        INSERT INTO notification_reads (event_id, device_id, read_at)
        SELECT id, :device, now()
        FROM notification_events
        WHERE id = ANY(:ids)
        ON CONFLICT (event_id, device_id) DO NOTHING
    """), {"device": payload.device_id, "ids": payload.notification_ids})
    db.commit()
    return {"marked_read": result.rowcount or 0}


class PushRegistration(BaseModel):
    device_id: str = Field(min_length=8, max_length=80)
    token: str = Field(max_length=200, pattern=r"^Expo(nent)?PushToken\[.+\]$")
    polling_unit_id: int | None = None
    inec_alerts: bool = True
    chat_rooms: str = Field(default="everyone,lga,ward,unit", max_length=40)
    chat_quiet: bool = True


@router.post("/devices")
def register_push_device(payload: PushRegistration, db: Session = Depends(get_db)):
    """Remember where to push notifications for one installed app."""
    keys = _scope_keys(db, payload.polling_unit_id)
    # One row per phone: drop any earlier row for this device or this token.
    db.execute(delete(PushDevice).where(or_(
        PushDevice.device_id == payload.device_id, PushDevice.token == payload.token)))
    db.add(PushDevice(
        device_id=payload.device_id, token=payload.token,
        unit_key=keys.get("unit", ""), ward_key=keys.get("ward", ""), lga_key=keys.get("lga", ""),
        inec_alerts=payload.inec_alerts,
        chat_rooms=payload.chat_rooms, chat_quiet=payload.chat_quiet,
    ))
    db.commit()
    return {"status": "registered"}


@router.get("/admin/history")
def list_admin_notification_history(
    limit: int = Query(30, ge=1, le=100),
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Return recent in-app announcements for the authenticated admin."""
    rows = db.execute(text("""
        SELECT n.id, n.title, n.body, n.scope, n.scope_key, n.created_at,
               COUNT(r.id) AS read_count
        FROM notification_events n
        LEFT JOIN notification_reads r ON r.event_id = n.id
        GROUP BY n.id, n.title, n.body, n.scope, n.scope_key, n.created_at
        ORDER BY n.created_at DESC, n.id DESC
        LIMIT :limit
    """), {"limit": limit}).mappings().all()
    return {
        "notifications": [
            {
                **dict(row),
                "created_at": row["created_at"].isoformat(),
                "read_count": int(row["read_count"] or 0),
            }
            for row in rows
        ]
    }


@router.post("/admin", status_code=201)
def create_admin_notification(
    payload: NotificationCreate,
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    keys = _scope_keys(db, payload.polling_unit_id)
    if payload.scope != "everyone" and payload.scope not in keys:
        raise HTTPException(400, "Choose a polling unit for this audience.")
    key = "everyone" if payload.scope == "everyone" else keys[payload.scope]
    event_id = create_notification_event(
        db, title=payload.title, body=payload.body, kind=payload.kind,
        url=payload.url, scope=payload.scope, scope_key=key,
        created_by=current_user.id, push=False,
    )
    db.commit()
    # Send now, not in the background, so the admin is told what happened.
    push = deliver(db.get_bind(), {
        "title": payload.title, "body": payload.body, "kind": payload.kind, "url": payload.url,
        "scope": payload.scope, "scope_key": key, "created_at": datetime.now(timezone.utc).isoformat(),
    }, check_receipts=True)
    return {"id": event_id, "status": "created", "push": push}
