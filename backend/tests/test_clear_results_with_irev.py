import unittest
from datetime import datetime, timezone

from sqlalchemy import create_engine, event, func, select
from sqlalchemy.orm import Session

from app.database import Base
from app.models import AuditLog, Election, IrevComparison, PartyResult, PollingUnit, ResultSubmission, User
from app.routes.election_admin import ClearElectionResultsRequest, clear_election_results


class ClearElectionResultsTests(unittest.TestCase):
    def test_clears_results_that_have_irev_comparisons(self):
        engine = create_engine("sqlite://")
        event.listen(engine, "connect", lambda connection, _: connection.execute("PRAGMA foreign_keys=ON"))
        Base.metadata.create_all(engine)

        def row(model, **values):
            for column in model.__table__.columns:
                if column.name in values or column.primary_key or column.nullable or column.default or column.server_default or column.foreign_keys:
                    continue
                kind = column.type.python_type
                values[column.name] = datetime.now(timezone.utc) if kind is datetime else kind(1) if kind in (int, bool, float) else column.name[:10] if kind is str else kind()
            item = model(**values)
            db.add(item)
            db.flush()
            return item

        with Session(engine) as db:
            admin = row(User, role="admin")
            election = row(Election, state="Rivers")
            unit = row(PollingUnit)
            submission = row(ResultSubmission, election_id=election.id, polling_unit_id=unit.id, agent_id=admin.id)
            row(PartyResult, submission_id=submission.id)
            row(IrevComparison, submission_id=submission.id, imported_by=admin.id, party_results={})
            db.commit()
            clear_election_results(election.id, ClearElectionResultsRequest(confirmation="CLEAR ELECTION RESULTS"), db=db, admin=admin)
            for model in (ResultSubmission, PartyResult, IrevComparison):
                self.assertEqual(db.scalar(select(func.count()).select_from(model)), 0)
