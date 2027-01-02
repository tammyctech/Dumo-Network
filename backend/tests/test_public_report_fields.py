import unittest

from app.models import IrevComparison, PublicResultReport


class PublicReportFieldTests(unittest.TestCase):
    def test_photo_check_flag_is_on_public_reports(self):
        self.assertIn("ai_flag", PublicResultReport.__table__.columns)
        self.assertNotIn("ai_flag", IrevComparison.__table__.columns)
