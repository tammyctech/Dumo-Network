import unittest
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

from app.routes.check_in import _counts


class CheckInTests(unittest.TestCase):
    def test_practice_check_ins_stop_counting_on_polling_day(self):
        now = datetime.now(timezone.utc)
        today = SimpleNamespace(election_date=now + timedelta(hours=1))
        later = SimpleNamespace(election_date=now + timedelta(days=10))
        self.assertTrue(_counts(now - timedelta(days=5), later))
        self.assertFalse(_counts(now - timedelta(days=5), today))
        self.assertTrue(_counts(now, today))
