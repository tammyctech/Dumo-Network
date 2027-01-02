"""Private chat between one polling unit agent and the administrators."""
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import AgentAssignment, DirectMessage, PollingUnit, User
from ..security import get_current_user, require_admin
from ..services.push_service import push_admins, queue_push

router = APIRouter(prefix="/api/messages", tags=["Agent and admin chat"])


class NewMessage(BaseModel):
    body: str = Field(min_length=1, max_length=2000)


def require_agent(user: User = Depends(get_current_user)) -> User:
    if user.role != "agent" or not user.is_active:
        raise HTTPException(403, "Agent access required")
    return user


def _find_agent(db: Session, agent_id: int) -> User:
    agent = db.get(User, agent_id)
    if agent is None or agent.role != "agent":
        raise HTTPException(404, "Agent not found")
    return agent


def _thread(db: Session, agent_id: int, reader_is_admin: bool) -> list[dict]:
    """The latest messages, oldest first. Opening them marks the other side's as read."""
    db.execute(update(DirectMessage).where(
        DirectMessage.agent_id == agent_id, DirectMessage.from_admin.is_not(reader_is_admin),
        DirectMessage.read_at.is_(None)).values(read_at=datetime.now(timezone.utc)))
    db.commit()
    rows = db.execute(
        select(DirectMessage, User.full_name)
        .join(User, User.id == DirectMessage.sender_id, isouter=True)
        .where(DirectMessage.agent_id == agent_id)
        .order_by(DirectMessage.id.desc()).limit(200)
    ).all()
    return [{"id": row.id, "from_admin": row.from_admin, "sender": name or "Administrator",
             "body": row.body, "created_at": row.created_at, "read": row.read_at is not None}
            for row, name in reversed(rows)]


def _save(db: Session, agent_id: int, sender: User, body: str) -> DirectMessage:
    body = body.strip()
    if not body:
        raise HTTPException(422, "Write a message first.")
    message = DirectMessage(agent_id=agent_id, sender_id=sender.id,
                            from_admin=sender.role == "admin", body=body)
    db.add(message)
    db.commit()
    return message


def _preview(body: str) -> str:
    return body if len(body) <= 120 else body[:120].rstrip() + "…"


@router.get("/unread")
def unread_count(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    query = select(func.count()).select_from(DirectMessage).where(DirectMessage.read_at.is_(None))
    if user.role == "admin":
        query = query.where(DirectMessage.from_admin.is_(False))
    else:
        query = query.where(DirectMessage.agent_id == user.id, DirectMessage.from_admin.is_(True))
    return {"count": db.scalar(query) or 0}


@router.get("/mine")
def my_messages(db: Session = Depends(get_db), agent: User = Depends(require_agent)):
    return {"messages": _thread(db, agent.id, reader_is_admin=False)}


@router.post("/mine", status_code=201)
def message_admin(payload: NewMessage, db: Session = Depends(get_db), agent: User = Depends(require_agent)):
    message = _save(db, agent.id, agent, payload.body)
    push_admins(db, title=f"Message from {agent.full_name}", body=_preview(message.body), kind="admin_message")
    return {"id": message.id}


@router.get("/threads")
def agent_threads(db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    """Every active agent, those with the newest messages first."""
    latest_ids = select(func.max(DirectMessage.id)).group_by(DirectMessage.agent_id)
    latest = {row.agent_id: row for row in db.scalars(
        select(DirectMessage).where(DirectMessage.id.in_(latest_ids)))}
    unread = dict(db.execute(
        select(DirectMessage.agent_id, func.count())
        .where(DirectMessage.from_admin.is_(False), DirectMessage.read_at.is_(None))
        .group_by(DirectMessage.agent_id)).all())
    units = {agent_id: f"{name} · {ward}, {lga}" for agent_id, name, ward, lga in db.execute(
        select(AgentAssignment.agent_id, PollingUnit.name, PollingUnit.ward, PollingUnit.lga)
        .join(PollingUnit, PollingUnit.id == AgentAssignment.polling_unit_id))}
    agents = db.scalars(select(User).where(User.role == "agent", User.is_active.is_(True))
                        .order_by(User.full_name)).all()
    threads = []
    for agent in agents:
        last = latest.get(agent.id)
        threads.append({
            "agent_id": agent.id, "full_name": agent.full_name, "unit": units.get(agent.id, ""),
            "unread": unread.get(agent.id, 0), "last_id": last.id if last else 0,
            "last_body": _preview(last.body) if last else "",
            "last_at": last.created_at if last else None,
        })
    threads.sort(key=lambda item: -item["last_id"])
    return {"threads": threads}


@router.get("/threads/{agent_id}")
def thread_with_agent(agent_id: int, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    _find_agent(db, agent_id)
    return {"messages": _thread(db, agent_id, reader_is_admin=True)}


@router.post("/threads/{agent_id}", status_code=201)
def message_agent(agent_id: int, payload: NewMessage, db: Session = Depends(get_db),
                  admin: User = Depends(require_admin)):
    agent = _find_agent(db, agent_id)
    message = _save(db, agent.id, admin, payload.body)
    queue_push(db, title="Message from PollEye Admin", body=_preview(message.body),
               kind="agent_message", scope="agent", scope_key=str(agent.id))
    db.commit()
    return {"id": message.id}
