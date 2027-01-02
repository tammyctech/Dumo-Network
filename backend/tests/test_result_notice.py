import unittest
from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.database import Base
from app.models import Election, PartyResult, PollingUnit, ResultEvidence, ResultSubmission, User
from app.routes.public_result_reports import result_notice, result_notice_photo


class ResultNoticeTests(unittest.TestCase):
    def test_shows_figures_and_sheet_without_the_sender(self):
        engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        Base.metadata.create_all(engine)
        with Session(engine) as db:
            agent = User(full_name="Agent", email="a@example.com", phone_number="+2348012345678",
                         hashed_password="unused", role="agent", is_active=True)
            unit = PollingUnit(code="32/01/01/001", name="Unit 1", state="Rivers", lga="Bonny", ward="Ward 1")
            election = Election(name="Governorship", state="Rivers", is_active=True,
                                election_date=datetime(2027, 2, 6, tzinfo=timezone.utc))
            db.add_all([agent, unit, election])
            db.flush()
            submission = ResultSubmission(election_id=election.id, polling_unit_id=unit.id, agent_id=agent.id,
                                          accredited_voters=20, valid_votes=15, rejected_votes=1)
            db.add(submission)
            db.flush()
            photo = ResultEvidence(submission_id=submission.id, file_path="sheet.jpg", image_data=b"jpeg-bytes")
            db.add_all([photo, PartyResult(submission_id=submission.id, party="APC", votes=5),
                        PartyResult(submission_id=submission.id, party="NDC", votes=10)])
            db.commit()

            notice = result_notice(result=submission.id, sheet=None, db=db)
            self.assertEqual([row["party"] for row in notice["party_results"]], ["NDC", "APC"])
            self.assertEqual(notice["sheets"], [f"/api/public-result-reports/notice/photo/{photo.id}"])
            self.assertNotIn("Agent", str(notice))
            self.assertEqual(result_notice_photo(photo.id, db=db).body, b"jpeg-bytes")
            with self.assertRaises(HTTPException):
                result_notice(result=999, sheet=None, db=db)


if __name__ == "__main__":
    unittest.main()
