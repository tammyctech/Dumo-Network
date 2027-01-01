"""Check whether INEC's public services load, and alert phones when key ones stop.

Only one public address per service is requested. "Down" means PollEye could not
load it from its server, which is not proof that it is down for everyone.
"""
import logging
import os
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

import httpx
from sqlalchemy import select

from ..database import SessionLocal
from ..models import NotificationEvent
from ..routes.notifications import create_notification_event

logger = logging.getLogger(__name__)

CHECK_SECONDS = 300
FIRST_CHECK_SECONDS = 20
FAILURES_FOR_DOWN = 3
SUCCESSES_FOR_UP = 2

# (key, name, address, send alerts, is an API whose root may answer 404)
SERVICES = (
    ("irev", "Results portal (IReV)", "https://www.inecelectionresults.ng/", True, False),
    ("results_data", "Results data service", "https://lv001-g.inecelectionresults.ng/api/v1", True, True),
    ("website", "INEC website", "https://www.inecnigeria.org/", True, False),
    ("cvr", "Voter registration and PVC", "https://cvr.inecnigeria.org/", True, False),
    ("locator", "Polling unit locator", "https://cvr.inecnigeria.org/pu", False, False),
    ("parties", "List of political parties", "https://www.inecnigeria.org/parties", False, False),
    ("imap", "Media accreditation (IMAP)", "https://imap.inecnigeria.org/guide", False, False),
    ("news", "INEC News", "https://inecnews.com/", False, False),
)


def down_title(name: str) -> str:
    return f"INEC {name.removeprefix('INEC ')} is down"[:120]


def up_title(name: str) -> str:
    return f"INEC {name.removeprefix('INEC ')} is back"[:120]


def probe(url: str, api: bool = False) -> bool | None:
    """True if it answers, False if it does not, None if it refused us."""
    try:
        with httpx.stream("GET", url, timeout=20, follow_redirects=True,
                          headers={"User-Agent": "PollEye/1.0"}) as response:
            status = response.status_code
    except httpx.HTTPError:
        return False
    if status >= 500:
        return False
    if status in (403, 429):
        return None
    return True if status < 400 or api else False


class ServiceState:
    def __init__(self) -> None:
        self.failures = 0
        self.successes = 0
        # Nothing is called down until it has loaded once from this server, so a
        # server that INEC blocks never tells everyone that INEC is down.
        self.ever_reached = False
        self.result: bool | None = None

    def record(self, result: bool | None) -> None:
        self.result = result
        if result is None:
            self.failures = self.successes = 0
        elif result:
            self.ever_reached = True
            self.successes, self.failures = self.successes + 1, 0
        else:
            self.failures, self.successes = self.failures + 1, 0

    @property
    def status(self) -> str:
        if self.result:
            return "working"
        if self.result is False and self.ever_reached:
            return "down"
        return "unknown"


class Monitor:
    def __init__(self, services=SERVICES) -> None:
        self.services = services
        self.states = {service[0]: ServiceState() for service in services}
        self.checked_at: datetime | None = None

    def check(self, session_factory=SessionLocal) -> None:
        with ThreadPoolExecutor(max_workers=len(self.services)) as pool:
            results = list(pool.map(lambda service: probe(service[2], service[4]), self.services))
        self.checked_at = datetime.now(timezone.utc)
        for (key, name, _, alerts, _), result in zip(self.services, results):
            state = self.states[key]
            state.record(result)
            if alerts:
                self._alert(session_factory, name, state)

    def _alert(self, session_factory, name: str, state: ServiceState) -> None:
        going_down = state.ever_reached and state.failures >= FAILURES_FOR_DOWN
        coming_up = state.successes >= SUCCESSES_FOR_UP
        if not (going_down or coming_up):
            return
        down, up = down_title(name), up_title(name)
        with session_factory() as db:
            # The last alert sent is the record of the state, so restarts do not repeat it.
            row = db.execute(
                select(NotificationEvent.title, NotificationEvent.created_at)
                .where(NotificationEvent.title.in_((down, up)))
                .order_by(NotificationEvent.id.desc())
                .limit(1)
            ).first()
            last = row.title if row else None
            if going_down and last != down:
                create_notification_event(
                    db, title=down, kind="inec_down",
                    body="PollEye could not load it on several checks. We will tell you when it is back.",
                )
            elif coming_up and last == down:
                since = row.created_at if row.created_at.tzinfo else row.created_at.replace(tzinfo=timezone.utc)
                # The alert went out after several failed checks, so count those too.
                seconds = (datetime.now(timezone.utc) - since).total_seconds() + (FAILURES_FOR_DOWN - 1) * CHECK_SECONDS
                create_notification_event(
                    db, title=up, kind="inec_up",
                    body=f"It is loading again. The problem lasted about {round(seconds / 60)} minutes.",
                )
            else:
                return
            db.commit()

    def summary(self) -> dict:
        return {
            "checked_at": self.checked_at.isoformat() if self.checked_at else None,
            "services": [
                {"key": key, "name": name, "status": self.states[key].status}
                for key, name, *_ in self.services
            ],
        }


monitor = Monitor()


def enabled() -> bool:
    return os.getenv("IREV_STATUS_ALERTS", "true").strip().lower() == "true"
