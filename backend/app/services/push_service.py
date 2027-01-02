"""Deliver in-app notification events to phones through Expo's push service."""
import logging
import os
import threading
import time
from datetime import datetime, timezone

import httpx
from sqlalchemy import delete, event, select
from sqlalchemy.orm import Session

from ..models import PushDevice, User

logger = logging.getLogger(__name__)

EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"
EXPO_RECEIPTS_URL = "https://exp.host/--/api/v2/push/getReceipts"
# Symbol shown before the heading on the phone, by kind of alert.
SYMBOLS = {
    "announcement": "📢", "result": "🗳️", "inec": "📅", "court": "⚖️",
    "urgent": "🟡", "security": "🔴", "incident": "🔴", "resolved": "🟢",
    "admin_result": "🗳️", "admin_incident": "🔴", "admin_application": "👤", "admin_sheet": "🗳️", "admin_unit": "📍",
    "inec_down": "🔴", "inec_up": "🟢", "inec_slow": "🟡", "inec_news": "📰", "community": "💬",
    "admin_message": "💬", "admin_irev": "⏱️", "agent_message": "💬",
}


def queue_push(db: Session, *, title: str, body: str, kind: str, scope: str, scope_key: str, url: str = "",
               exclude_device: str = "", image_url: str = "") -> None:
    """Hold a push until the surrounding transaction commits."""
    db.info.setdefault("pending_pushes", []).append(
        {"title": title[:120], "body": body[:2000], "kind": kind, "scope": scope, "scope_key": scope_key,
         "url": url[:500], "image_url": image_url[:500], "exclude_device": exclude_device, "created_at": datetime.now(timezone.utc).isoformat()}
    )


def _problem(item: dict) -> str:
    code = (item.get("details") or {}).get("error") or ""
    return " ".join(part for part in (code, item.get("message") or "") if part) or "Unknown error"


def push_admins(db: Session, *, title: str, body: str, kind: str) -> None:
    """Alert the phones of signed-in administrators. Call after the record is saved."""
    try:
        queue_push(db, title=title, body=body, kind=kind, scope="admins", scope_key="admins")
        db.commit()
    except Exception:
        logger.exception("Admin alert failed")


def deliver(bind, message: dict, check_receipts: bool = False) -> dict:
    """Send one push and report how many phones there were and what went wrong, if anything."""
    report = {"phones": 0, "accepted": 0, "problem": ""}
    try:
        with Session(bind) as db:
            query = select(PushDevice.token)
            column = {"unit": PushDevice.unit_key, "ward": PushDevice.ward_key, "lga": PushDevice.lga_key}.get(message["scope"])
            if column is not None:
                query = query.where(column == message["scope_key"])
            elif message["scope"] == "admins":
                query = query.join(User, User.id == PushDevice.admin_user_id).where(
                    User.role == "admin", User.is_active.is_(True))
            elif message["scope"] == "agent":
                query = query.join(User, User.id == PushDevice.agent_user_id).where(
                    User.id == int(message["scope_key"]), User.is_active.is_(True))
            elif message["scope"] != "everyone":
                return report
            if message["kind"] in ("inec_down", "inec_up", "inec_news", "inec_slow"):
                query = query.where(PushDevice.inec_alerts.is_(True))
            if message["kind"] == "community":
                query = query.where(PushDevice.chat_rooms.contains(message["scope"]),
                                    PushDevice.device_id != message.get("exclude_device", ""))
                # Quiet at night is 10 pm to 6 am in Nigeria (UTC+1).
                hour = (datetime.now(timezone.utc).hour + 1) % 24
                if hour >= 22 or hour < 6:
                    query = query.where(PushDevice.chat_quiet.is_(False))
            tokens = list(db.scalars(query))
            expired: list[str] = []
            ticket_ids: list[str] = []
            report["phones"] = len(tokens)
            # Phones limit a push to about 4 KB, so long messages are cut here; the app keeps the full text.
            text = message["body"] if len(message["body"]) <= 900 else message["body"][:900].rstrip() + "…"
            data = {key: message.get(key, "") for key in ("kind", "title", "url", "created_at")}
            data["body"] = text if str(message["kind"]).startswith("inec") else ""
            image = message.get("image_url") or ""
            if image:
                data["image_url"], data["body"] = image, text
            if image.startswith("/"):
                image = os.getenv("PUBLIC_API_URL", "https://dumo-network-api.onrender.com").rstrip("/") + image
            rich = {"richContent": {"image": image}} if image else {}
            for start in range(0, len(tokens), 100):
                batch = tokens[start:start + 100]
                response = httpx.post(EXPO_PUSH_URL, timeout=20, json=[
                    {"to": token, "title": f'{SYMBOLS.get(message["kind"], "📢")} {message["title"]}', "body": text, "sound": "default",
                     "channelId": "default", "data": data, **rich}
                    for token in batch
                ])
                response.raise_for_status()
                for token, ticket in zip(batch, response.json().get("data", [])):
                    if (ticket.get("details") or {}).get("error") == "DeviceNotRegistered":
                        expired.append(token)
                    if ticket.get("status") == "error":
                        report["problem"] = _problem(ticket)
                        logger.error("Push rejected: %s", report["problem"])
                    else:
                        report["accepted"] += 1
                        if ticket.get("id"):
                            ticket_ids.append(ticket["id"])
            if expired:
                db.execute(delete(PushDevice).where(PushDevice.token.in_(expired)))
                db.commit()
        # Errors from Google (such as a missing Firebase key) only show up in the receipts.
        if check_receipts and ticket_ids:
            time.sleep(3)
            response = httpx.post(EXPO_RECEIPTS_URL, timeout=20, json={"ids": ticket_ids[:1000]})
            response.raise_for_status()
            failed = [item for item in response.json().get("data", {}).values() if item.get("status") == "error"]
            if failed:
                report["accepted"] -= len(failed)
                report["problem"] = _problem(failed[0])
                logger.error("Push not delivered: %s", report["problem"])
    except Exception as exc:
        logger.exception("Push delivery failed")
        report["problem"] = report["problem"] or f"Could not reach the push service ({type(exc).__name__})."
    return report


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
