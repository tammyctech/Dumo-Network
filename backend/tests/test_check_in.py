import unittest
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

from app.routes.check_in import _counts, place


class CheckInTests(unittest.TestCase):
    def test_location_allows_for_gps_error_only_so_far(self):
        self.assertEqual(place(450, 200), "at_unit")
        self.assertEqual(place(2000, 20), "away")
        self.assertEqual(place(100, 5000), "unknown")
        self.assertEqual(place(None, None), "unknown")

    def test_practice_check_ins_stop_counting_on_polling_day(self):
        now = datetime.now(timezone.utc)
        today = SimpleNamespace(election_date=now + timedelta(hours=1))
        later = SimpleNamespace(election_date=now + timedelta(days=10))
        self.assertTrue(_counts(now - timedelta(days=5), later))
        self.assertFalse(_counts(now - timedelta(days=5), today))
        self.assertTrue(_counts(now, today))
