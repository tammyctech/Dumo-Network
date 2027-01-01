import os
import unittest
from unittest.mock import patch

os.environ.setdefault("DATABASE_URL", "sqlite://")

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.models import NotificationEvent
from app.services import irev_status

SERVICE = (("irev", "Results portal (IReV)", "https://example.test/", True, False),)


class InecStatusTests(unittest.TestCase):
    def setUp(self):
        for name, value in (("FAILURES_FOR_DOWN", 3), ("SUCCESSES_FOR_UP", 2)):
            patcher = patch.object(irev_status, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)
        engine = create_engine("sqlite://")
        NotificationEvent.__table__.create(engine)
        self.sessions = lambda: Session(engine)

    def run_checks(self, monitor, *results):
        with patch.object(irev_status, "probe", side_effect=results):
            for _ in results:
                monitor.check(self.sessions)
        with self.sessions() as db:
            return list(db.scalars(select(NotificationEvent.title).order_by(NotificationEvent.id)))

    def test_alerts_once_when_down_and_once_when_back(self):
        monitor = irev_status.Monitor(SERVICE)
        self.assertEqual(self.run_checks(monitor, True, True, False, False), [])
        self.assertEqual(monitor.summary()["services"][0]["status"], "down")
        titles = self.run_checks(monitor, False, False, True, True, True)
        name = SERVICE[0][1]
        self.assertEqual(titles, [irev_status.down_title(name), irev_status.up_title(name)])

    def test_never_reached_or_refused_is_unknown_and_silent(self):
        monitor = irev_status.Monitor(SERVICE)
        self.assertEqual(self.run_checks(monitor, False, False, False, None, None), [])
        self.assertEqual(monitor.summary()["services"][0]["status"], "unknown")

    def test_sustained_slowness_alerts_once(self):
        monitor = irev_status.Monitor(SERVICE)
        with patch.object(irev_status, "SLOW_SECONDS", -1):
            self.assertEqual(self.run_checks(monitor, *[True] * (irev_status.SLOW_CHECKS - 1)), [])
            titles = self.run_checks(monitor, True, False, *[True] * irev_status.SLOW_CHECKS)
        self.assertEqual(titles, [irev_status.slow_title(SERVICE[0][1])])


if __name__ == "__main__":
    unittest.main()
