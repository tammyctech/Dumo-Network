import os
import unittest
from datetime import datetime, timezone

os.environ.setdefault("DATABASE_URL", "sqlite://")

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.database import Base
from app.models import Election, PartyResult, PollingUnit, ResultSubmission, Ward
from app.routes.public_results import public_candidate_standing


class CandidateStandingTests(unittest.TestCase):
    def test_counts_position_leads_and_quarter_of_votes(self):
        engine = create_engine("sqlite://")
        Base.metadata.create_all(engine)
        with Session(engine) as db:
            election = Election(name="Rivers Governorship", state="Rivers", election_date=datetime(2027, 2, 6, tzinfo=timezone.utc))
            db.add(election)
            for lga in ("Bonny", "Okrika"):
                db.add(Ward(state="Rivers", lga=lga, name="Ward 1", ward_number=1))
            # Bonny: ADC leads. Okrika: a tie, so nobody leads.
            for index, (lga, adc, apc) in enumerate((("Bonny", 30, 10), ("Okrika", 20, 20))):
                unit = PollingUnit(code=f"PU-{index}", name=f"Unit {index}", state="Rivers", lga=lga, ward="Ward 1")
                db.add(unit)
                db.flush()
                submission = ResultSubmission(
                    election_id=election.id, polling_unit_id=unit.id, agent_id=1, accredited_voters=adc + apc,
                    valid_votes=adc + apc, rejected_votes=0, verification_status="pending",
                )
                db.add(submission)
                db.flush()
                db.add(PartyResult(submission_id=submission.id, party="ADC", votes=adc))
                db.add(PartyResult(submission_id=submission.id, party="APC", votes=apc))
            db.commit()

            standing = public_candidate_standing(election.id, "adc", db)

        self.assertEqual((standing["position"], standing["votes"], standing["tied"]), (1, 50, False))
        self.assertEqual(standing["polling_units"], {"leading": 1, "reported": 2, "total": 2})
        self.assertEqual(standing["wards"]["leading"], 1)
        self.assertEqual(standing["lgas"]["leading"], 1)
        self.assertEqual(standing["lgas"]["with_25_percent"], 2)


if __name__ == "__main__":
    unittest.main()
