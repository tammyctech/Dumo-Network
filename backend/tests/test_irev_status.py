import os
import unittest
from unittest.mock import patch

os.environ.setdefault("DATABASE_URL", "sqlite://")

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.models import NotificationEvent
from app.services import irev_status


class IrevStatusTests(unittest.TestCase):
    def setUp(self):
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
        monitor = irev_status.IrevStatus()
        titles = self.run_checks(monitor, True, True, False, False)
        self.assertEqual(titles, [])
        titles = self.run_checks(monitor, False, False, True, True, True)
        self.assertEqual(titles, [irev_status.DOWN_TITLE, irev_status.UP_TITLE])

    def test_never_reached_or_refused_sends_nothing(self):
        monitor = irev_status.IrevStatus()
        self.assertEqual(self.run_checks(monitor, False, False, False, None, None), [])


if __name__ == "__main__":
    unittest.main()
