import os
import unittest
from unittest.mock import patch

os.environ.setdefault("DATABASE_URL", "sqlite://")

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.models import NotificationEvent
from app.services import inec_news

OLD = '<a href="/press/old-release">Extension of the PVC collection period</a>'
NEW = '<a href="https://www.inecnigeria.org/press/new-release"><img></a><a href="/press/new-release">A brand new press release</a>'


class InecNewsTests(unittest.TestCase):
    def test_only_new_releases_are_sent_once(self):
        engine = create_engine("sqlite://")
        NotificationEvent.__table__.create(engine)
        watcher = inec_news.NewsWatcher()
        pages = [inec_news.headlines(page) for page in (OLD, NEW + OLD, NEW + OLD)]
        with patch.object(inec_news, "fetch", side_effect=pages):
            for _ in pages:
                watcher.check(lambda: Session(engine))
        with Session(engine) as db:
            titles = list(db.scalars(select(NotificationEvent.title)))
        self.assertEqual(titles, ["A brand new press release"])


if __name__ == "__main__":
    unittest.main()
