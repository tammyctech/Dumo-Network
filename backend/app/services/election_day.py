"""The 8 am election-day greeting, sent once to every phone."""
from datetime import datetime, timedelta, timezone

from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..database import engine
from ..models import Election
from ..routes.notifications import create_notification_event

# Nigeria is UTC+1 all year.
LAGOS = timezone(timedelta(hours=1))
SEND_FROM_HOUR = 8
# A server that wakes up after voting has begun stays quiet.
SEND_BEFORE = (8, 30)
TITLE = "Good morning! It's Election Day"
BODY = ("Accreditation and voting start at 8:30 am and end at 2:30 pm. "
        "Go with your PVC, stay peaceful and protect your vote. Your voice counts!")


def send_if_due(db: Session | None = None, now: datetime | None = None) -> bool:
    """Send the greeting if today has an active election and it is just after 8 am."""
    if db is None:
        with Session(engine) as session:
            return send_if_due(session, now)
    local = (now or datetime.now(timezone.utc)).astimezone(LAGOS)
    if not (local.hour == SEND_FROM_HOUR and (local.hour, local.minute) < SEND_BEFORE):
        return False
    dates = db.scalars(select(Election.election_date).where(Election.is_active.is_(True))).all()
    today = local.date()
    if not any(value and (value if value.tzinfo else value.replace(tzinfo=timezone.utc)).astimezone(LAGOS).date() == today
               for value in dates):
        return False
    try:
        # The key is unique, so only one server process gets to send.
        db.execute(text("INSERT INTO app_config (key, value) VALUES (:key, 'sent')"),
                   {"key": f"election_day_greeting_{today.isoformat()}"})
        create_notification_event(db, title=TITLE, body=BODY, kind="announcement")
        db.commit()
    except IntegrityError:
        db.rollback()
        return False
    return True
