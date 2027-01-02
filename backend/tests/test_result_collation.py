import unittest
from datetime import datetime, timedelta
from types import SimpleNamespace
from unittest.mock import MagicMock

from app.routes.result_details import collate_results


class CollationTests(unittest.TestCase):
    def test_counts_only_newest_report_per_unit(self):
        units = [SimpleNamespace(id=1, name="U1", lga="Khana", ward="W"), SimpleNamespace(id=2, name="U2", lga="Khana", ward="W")]
        reports = [SimpleNamespace(id=n, polling_unit_id=1, accredited_voters=100, valid_votes=v, rejected_votes=0) for n, v in ((1, 10), (2, 20))]
        party = [SimpleNamespace(submission_id=2, party="APC", votes=20)]
        db = MagicMock()
        db.scalars.side_effect = [MagicMock(all=lambda: units), MagicMock(all=lambda: reports), party]
        result = collate_results(election_id=1, db=db, current_user=SimpleNamespace(role="admin"))
        self.assertEqual((result["units"], result["reported"], result["valid_votes"]), (2, 1, 20))
        self.assertEqual(result["children"][0]["leader"], {"party": "APC", "votes": 20})
