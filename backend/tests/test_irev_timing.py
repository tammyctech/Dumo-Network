import unittest

import httpx
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base
from app.services import irev_timing

WARD = "a" * 24


def answer(request: httpx.Request) -> httpx.Response:
    if "/lga/state/" in request.url.path:
        return httpx.Response(200, json={"data": [{"lga": {"name": "Bonny"}, "wards": [{"_id": WARD, "name": "Ward 1"}]}]})
    if request.url.path.endswith("/pus"):
        return httpx.Response(200, json={"data": [{"document": {"url": "https://docs.inecelectionresults.ng/a.jpg"}}]})
    return httpx.Response(403)


class IrevTimingTests(unittest.TestCase):
    def test_times_each_page_and_keeps_the_report(self):
        engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        Base.metadata.create_all(engine)
        with engine.begin() as connection:
            connection.execute(text("CREATE TABLE IF NOT EXISTS app_config (key VARCHAR(40) PRIMARY KEY, value TEXT NOT NULL)"))
        sessions = sessionmaker(bind=engine, class_=Session)
        irev_timing.run_check(sessions, httpx.MockTransport(answer))
        with sessions() as db:
            steps = irev_timing.history(db)[0]["steps"]
        self.assertEqual([step["page"] for step in steps],
                         ["LGA and ward list", "Unit list (Ward 1)", "Polling unit result sheet"])
        self.assertEqual([step["problem"] for step in steps], ["", "", "refused us (403)"])
        engine.dispose()

    def test_long_waits_are_written_in_minutes(self):
        self.assertEqual(irev_timing.duration(125), "2 min 5 s")


if __name__ == "__main__":
    unittest.main()
