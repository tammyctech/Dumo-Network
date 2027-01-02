import os
import unittest

os.environ.setdefault("DATABASE_URL", "sqlite://")

from pydantic import ValidationError
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from app.routes import app_config


class AppConfigTests(unittest.TestCase):
    def test_saves_only_what_was_sent(self):
        engine = create_engine("sqlite://")
        with engine.begin() as conn:
            conn.execute(text("CREATE TABLE app_config (key VARCHAR(40) PRIMARY KEY, value TEXT NOT NULL)"))
        theme = {"primary": "#0f766e", "header": "#132440", "background": "#F5F6F7"}
        with Session(engine) as db:
            app_config.save_config(app_config.ConfigUpdate(theme=theme), db=db, _=None)
            video = {"title": "How to vote", "url": "https://youtu.be/abcdefghijk"}
            saved = app_config.save_config(app_config.ConfigUpdate(videos=[video]), db=db, _=None)
            self.assertEqual(saved["theme"]["primary"], "#0F766E")
            self.assertEqual(saved["videos"], [video])
            reset = app_config.save_config(app_config.ConfigUpdate(theme=None), db=db, _=None)
            self.assertIsNone(reset["theme"])

    def test_rejects_unreadable_colours_and_other_links(self):
        with self.assertRaises(ValidationError):
            app_config.Theme(primary="#FFFF00", header="#132440", background="#F5F6F7")
        with self.assertRaises(ValidationError):
            app_config.Theme(primary="#0F766E", header="#132440", background="#000000")
        with self.assertRaises(ValidationError):
            app_config.Video(title="Bad", url="https://example.com/video")


if __name__ == "__main__":
    unittest.main()
