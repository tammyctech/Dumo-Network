import unittest
from datetime import datetime, timezone

from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.database import Base
from app.models import (
    AgentAssignment, Election, PartyResult, PollingUnit, ResultSubmission, User,
)
from app.routes.polling_units import get_polling_units, polling_units_summary
from app.routes.dashboard_statistics import dashboard_statistics


class DashboardAgentCoverageTests(unittest.TestCase):
    def test_agent_coverage_is_available_without_an_election(self):
        engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(engine)
        with Session(engine) as db:
            admin = User(
                full_name="Admin",
                email="admin@example.com",
                hashed_password="unused",
                role="admin",
                is_active=True,
            )
            agent = User(
                full_name="Agent",
                email="agent@example.com",
                phone_number="+2348012345678",
                hashed_password="unused",
                role="agent",
                is_active=True,
            )
            filled = PollingUnit(
                code="32/01/01/001", name="Unit 1", state="Rivers",
                lga="Abua/Odual", ward="Ward 1",
            )
            vacant = PollingUnit(
                code="32/01/01/002", name="Unit 2", state="Rivers",
                lga="Abua/Odual", ward="Ward 1",
            )
            legacy_unit = PollingUnit(
                code="32/01/01/003", name="Unit 3", state="Rivers",
                lga="Abua/Odual", ward="Ward 1",
            )
            db.add_all([admin, agent, filled, vacant, legacy_unit])
            db.flush()
            db.add(AgentAssignment(
                election_id=None,
                polling_unit_id=filled.id,
                agent_id=agent.id,
            ))
            db.add(AgentAssignment(
                election_id=None,
                polling_unit_id=legacy_unit.id,
                agent_id=admin.id,
            ))
            db.commit()

            result = dashboard_statistics(None, db, admin)

            self.assertEqual(result["total_polling_units"], 3)
            self.assertEqual(result["assigned_polling_units"], 1)
            self.assertEqual(result["unassigned_polling_units"], 2)
            self.assertEqual(result["assignment_coverage_percent"], 33.33)
            self.assertEqual(result["lga_agent_coverage"], [{
                "lga": "Abua/Odual",
                "total_polling_units": 3,
                "assigned_polling_units": 1,
                "unassigned_polling_units": 2,
            }])
        engine.dispose()

    def test_agents_only_see_their_own_lga(self):
        engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(engine)
        with Session(engine) as db:
            agent = User(
                full_name="Agent", email="agent@example.com",
                phone_number="+2348012345678", hashed_password="unused",
                role="agent", is_active=True,
            )
            unassigned = User(
                full_name="New", email="new@example.com",
                phone_number="+2348012345679", hashed_password="unused",
                role="agent", is_active=True,
            )
            own = PollingUnit(
                code="32/01/01/001", name="Unit 1", state="Rivers",
                lga="Abua/Odual", ward="Ward 1",
            )
            other = PollingUnit(
                code="32/02/01/001", name="Unit 2", state="Rivers",
                lga="Ahoada East", ward="Ward 1",
            )
            election = Election(
                name="Governorship", state="Rivers", is_active=True,
                election_date=datetime(2027, 3, 1, tzinfo=timezone.utc),
            )
            db.add_all([agent, unassigned, own, other, election])
            db.flush()
            db.add(AgentAssignment(
                election_id=None, polling_unit_id=own.id, agent_id=agent.id,
            ))
            for unit, accredited in ((own, 100), (other, 900)):
                submission = ResultSubmission(
                    election_id=election.id, polling_unit_id=unit.id,
                    agent_id=agent.id, accredited_voters=accredited,
                    valid_votes=accredited, rejected_votes=0,
                )
                db.add(submission)
                db.flush()
                db.add(PartyResult(
                    submission_id=submission.id, party="APC", votes=accredited,
                ))
            db.commit()

            result = dashboard_statistics(None, db, agent)

            self.assertEqual(result["scope_lgas"], ["Abua/Odual"])
            self.assertEqual(result["total_polling_units"], 1)
            self.assertEqual(result["submitted_polling_units"], 1)
            self.assertEqual(result["accredited_voters"], 100)
            self.assertEqual(result["party_totals"], [{"party": "APC", "votes": 100}])
            self.assertEqual([row["lga"] for row in result["lga_progress"]], ["Abua/Odual"])
            self.assertEqual([row["lga"] for row in result["recent_submissions"]], ["Abua/Odual"])
            self.assertEqual([unit.lga for unit in get_polling_units(db, agent)], ["Abua/Odual"])
            self.assertEqual(polling_units_summary(db, agent)["total_polling_units"], 1)

            empty = dashboard_statistics(None, db, unassigned)
            self.assertEqual(empty["total_polling_units"], 0)
            self.assertEqual(empty["recent_submissions"], [])
        engine.dispose()


if __name__ == "__main__":
    unittest.main()
