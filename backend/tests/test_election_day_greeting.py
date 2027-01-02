import unittest
from datetime import datetime, timezone

from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from app.database import Base
from app.models import Election
from app.services.election_day import send_if_due


class ElectionDayGreetingTests(unittest.TestCase):
    def test_sent_once_at_eight_on_election_day(self):
        engine = create_engine("sqlite://")
        Base.metadata.create_all(engine)
        with Session(engine) as db:
            db.execute(text("CREATE TABLE IF NOT EXISTS app_config (key VARCHAR(100) PRIMARY KEY, value TEXT)"))
            db.add(Election(name="Presidential", state="Rivers", is_active=True,
                            election_date=datetime(2027, 1, 16, tzinfo=timezone.utc)))
            db.commit()
            at = lambda day, hour, minute=0: datetime(2027, 1, day, hour, minute, tzinfo=timezone.utc)
            # 07:00 UTC is 08:00 in Nigeria.
            self.assertFalse(send_if_due(db, at(15, 7)))
            self.assertFalse(send_if_due(db, at(16, 6, 59)))
            self.assertTrue(send_if_due(db, at(16, 7)))
            self.assertFalse(send_if_due(db, at(16, 7, 5)))
            self.assertEqual(db.execute(text("SELECT count(*) FROM notification_events")).scalar(), 1)
        engine.dispose()


if __name__ == "__main__":
    unittest.main()
