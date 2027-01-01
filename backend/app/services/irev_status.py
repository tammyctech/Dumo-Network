"""Tell users when INEC's IReV result portal cannot be reached, and when it is back.

Only the public front page is requested. "Unreachable" means PollEye could not
load it, which is not proof that INEC's server is down for everyone.
"""
import logging
import os
from datetime import datetime, timezone

import httpx
from sqlalchemy import select

from ..database import SessionLocal
from ..models import NotificationEvent
from ..routes.notifications import create_notification_event

logger = logging.getLogger(__name__)

URL = "https://www.inecelectionresults.ng/"
CHECK_SECONDS = 300
FAILURES_FOR_DOWN = 3
SUCCESSES_FOR_UP = 2
DOWN_TITLE = "INEC IReV portal unreachable"
UP_TITLE = "INEC IReV portal is back"


def probe() -> bool | None:
    """True if the portal loads, False if it does not, None if it refused us."""
    try:
        with httpx.stream("GET", URL, timeout=20, follow_redirects=True,
                          headers={"User-Agent": "PollEye/1.0"}) as response:
            status = response.status_code
    except httpx.HTTPError:
        return False
    if status >= 500:
        return False
    return True if status < 400 else None


class IrevStatus:
    def __init__(self) -> None:
        self.failures = 0
        self.successes = 0
        # Alerts need one successful load first, so a server that INEC blocks
        # never tells everyone that the portal is down.
        self.ever_reached = False
        self.reachable: bool | None = None
        self.checked_at: datetime | None = None

    def check(self, session_factory=SessionLocal) -> None:
        result = probe()
        self.checked_at = datetime.now(timezone.utc)
        self.reachable = result
        if result is None:
            self.failures = self.successes = 0
            return
        if result:
            self.ever_reached = True
            self.successes, self.failures = self.successes + 1, 0
        else:
            self.failures, self.successes = self.failures + 1, 0
        going_down = self.ever_reached and self.failures >= FAILURES_FOR_DOWN
        coming_up = self.successes >= SUCCESSES_FOR_UP
        if not (going_down or coming_up):
            return
        with session_factory() as db:
            # The last alert sent is the record of the state, so restarts do not repeat it.
            last = db.scalar(
                select(NotificationEvent.title)
                .where(NotificationEvent.title.in_((DOWN_TITLE, UP_TITLE)))
                .order_by(NotificationEvent.id.desc())
                .limit(1)
            )
            if going_down and last != DOWN_TITLE:
                create_notification_event(
                    db, title=DOWN_TITLE, kind="urgent",
                    body="PollEye could not load INEC's IReV result portal on several checks. "
                         "It may be down. We will tell you when it is back.",
                )
            elif coming_up and last == DOWN_TITLE:
                create_notification_event(
                    db, title=UP_TITLE, kind="resolved",
                    body="INEC's IReV result portal is loading again.",
                )
            else:
                return
            db.commit()

    def summary(self) -> dict:
        state = {True: "reachable", False: "unreachable", None: "unknown"}[self.reachable]
        return {
            "status": state,
            "ever_reached": self.ever_reached,
            "checked_at": self.checked_at.isoformat() if self.checked_at else None,
        }


monitor = IrevStatus()


def enabled() -> bool:
    return os.getenv("IREV_STATUS_ALERTS", "true").strip().lower() == "true"
