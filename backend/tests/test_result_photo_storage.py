import asyncio
import unittest
from datetime import datetime, timezone
from io import BytesIO

from fastapi import HTTPException
from PIL import Image
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool
from starlette.datastructures import Headers, UploadFile

from app.database import Base
from app.models import AgentAssignment, Election, PollingUnit, ResultSubmission, User
from app.routes.result_details import view_result_evidence
from app.routes.result_uploads import check_result_photo, submissions_missing_photos, upload_result_sheet


class ResultPhotoStorageTests(unittest.TestCase):
    def test_photo_is_listed_as_missing_then_stored_and_served(self):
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
            unit = PollingUnit(
                code="32/01/01/001", name="Unit 1", state="Rivers",
                lga="Abua/Odual", ward="Ward 1",
            )
            election = Election(
                name="Governorship", state="Rivers", is_active=True,
                election_date=datetime(2027, 2, 6, tzinfo=timezone.utc),
            )
            db.add_all([agent, unit, election])
            db.flush()
            db.add(AgentAssignment(election_id=None, polling_unit_id=unit.id, agent_id=agent.id))
            submission = ResultSubmission(
                election_id=election.id, polling_unit_id=unit.id, agent_id=agent.id,
                accredited_voters=10, valid_votes=10, rejected_votes=0,
            )
            db.add(submission)
            db.commit()

            missing = submissions_missing_photos(db, agent)["submissions"]
            self.assertEqual([row["submission_id"] for row in missing], [submission.id])

            picture = BytesIO()
            Image.new("RGB", (20, 20), "white").save(picture, format="PNG")
            content = picture.getvalue()
            picture.seek(0)
            upload = UploadFile(
                file=picture, filename="sheet.png",
                headers=Headers({"content-type": "image/png"}),
            )
            saved = asyncio.run(upload_result_sheet(submission.id, upload, db, agent))

            self.assertEqual(submissions_missing_photos(db, agent)["submissions"], [])
            response = view_result_evidence(submission.id, saved["evidence_id"], db, agent)
            self.assertEqual(response.media_type, "image/png")
            self.assertTrue(response.body.startswith(b"\x89PNG"))

            def sheet():
                return UploadFile(file=BytesIO(content), filename="sheet.png",
                                  headers=Headers({"content-type": "image/png"}))

            # Sending it again to the same result, after a lost reply, adds nothing.
            again = asyncio.run(upload_result_sheet(submission.id, sheet(), db, agent))
            self.assertEqual(again["evidence_id"], saved["evidence_id"])

            # The same picture is refused before any figures are sent, and on another result.
            other = ResultSubmission(
                election_id=election.id, polling_unit_id=unit.id, agent_id=agent.id,
                accredited_voters=10, valid_votes=10, rejected_votes=0, version=2,
            )
            db.add(other)
            db.commit()
            for attempt in (check_result_photo(sheet(), db, agent),
                            upload_result_sheet(other.id, sheet(), db, agent)):
                with self.assertRaises(HTTPException) as repeated:
                    asyncio.run(attempt)
                self.assertEqual(repeated.exception.status_code, 409)
        engine.dispose()


if __name__ == "__main__":
    unittest.main()
