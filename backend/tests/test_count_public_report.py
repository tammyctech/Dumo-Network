import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock

from fastapi import HTTPException

from app.models import PartyResult, ResultEvidence, ResultSubmission
from app.routes.public_result_reports import count_public_report


def report(status):
    return SimpleNamespace(id=4, election_id=1, polling_unit_id=2, accredited_voters=100, valid_votes=90,
                           rejected_votes=1, party_results={"ndc": 90}, image_path="a.jpg", image_data=b"x",
                           verification_status=status)


class CountPublicReportTests(unittest.TestCase):
    def test_adds_votes_and_sheet_to_the_record_once(self):
        sheet = report("unverified")
        db = MagicMock()
        db.scalar.side_effect = [sheet, None]
        count_public_report(4, db=db, admin=SimpleNamespace(id=7))
        added = [call.args[0] for call in db.add.call_args_list]
        for kind in (ResultSubmission, PartyResult, ResultEvidence):
            self.assertTrue(any(isinstance(item, kind) for item in added))
        self.assertEqual(sheet.verification_status, "counted")
        db.scalar.side_effect = [sheet]
        with self.assertRaises(HTTPException):
            count_public_report(4, db=db, admin=SimpleNamespace(id=7))
