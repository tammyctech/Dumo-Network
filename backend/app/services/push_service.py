"""Deliver in-app notification events to phones through Expo's push service."""
import logging
import threading
from datetime import datetime, timezone

import httpx
from sqlalchemy import delete, event, select
from sqlalchemy.orm import Session

from ..models import PushDevice

logger = logging.getLogger(__name__)

EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"
# Chat messages stay in the bell list only; pushing each one would flood phones.
SILENT_KINDS = {"community"}
# Symbol shown before the heading on the phone, by kind of alert.
SYMBOLS = {
    "announcement": "📢", "result": "🗳️", "inec": "📅", "court": "⚖️",
    "urgent": "🟡", "security": "🔴", "incident": "🔴", "resolved": "🟢",
    "inec_down": "🔴", "inec_up": "🟢", "inec_slow": "🟡", "inec_news": "📰",
}


def queue_push(db: Session, *, title: str, body: str, kind: str, scope: str, scope_key: str, url: str = "") -> None:
    """Hold a push until the surrounding transaction commits."""
    if kind in SILENT_KINDS:
        return
    db.info.setdefault("pending_pushes", []).append(
        {"title": title[:120], "body": body[:500], "kind": kind, "scope": scope, "scope_key": scope_key,
         "url": url[:500], "created_at": datetime.now(timezone.utc).isoformat()}
    )


def deliver(bind, message: dict) -> None:
    try:
        with Session(bind) as db:
            query = select(PushDevice.token)
            column = {"unit": PushDevice.unit_key, "ward": PushDevice.ward_key, "lga": PushDevice.lga_key}.get(message["scope"])
            if column is not None:
                query = query.where(column == message["scope_key"])
            elif message["scope"] != "everyone":
                return
            if message["kind"] in ("inec_down", "inec_up", "inec_news", "inec_slow"):
                query = query.where(PushDevice.inec_alerts.is_(True))
            tokens = list(db.scalars(query))
            expired: list[str] = []
            for start in range(0, len(tokens), 100):
                batch = tokens[start:start + 100]
                response = httpx.post(EXPO_PUSH_URL, timeout=20, json=[
                    {"to": token, "title": f'{SYMBOLS.get(message["kind"], "📢")} {message["title"]}', "body": message["body"], "sound": "default",
                     "channelId": "default", "data": {key: message.get(key, "") for key in ("kind", "title", "body", "url", "created_at")}}
                    for token in batch
                ])
                response.raise_for_status()
                for token, ticket in zip(batch, response.json().get("data", [])):
                    if (ticket.get("details") or {}).get("error") == "DeviceNotRegistered":
                        expired.append(token)
            if expired:
                db.execute(delete(PushDevice).where(PushDevice.token.in_(expired)))
                db.commit()
    except Exception:
        logger.exception("Push delivery failed")


@event.listens_for(Session, "after_commit")
def _send_after_commit(session: Session) -> None:
    messages = session.info.pop("pending_pushes", [])
    # SQLite is only used by tests and shares one connection, which a background
    # thread would disturb. Delivery itself is tested by calling deliver().
    if not messages or session.get_bind().dialect.name == "sqlite":
        return
    for message in messages:
        threading.Thread(target=deliver, args=(session.get_bind(), message), daemon=True).start()


@event.listens_for(Session, "after_rollback")
def _discard_after_rollback(session: Session) -> None:
    session.info.pop("pending_pushes", None)
