import unittest
from io import BytesIO
from unittest.mock import patch

from PIL import Image

from app.services.sheet_check import looks_like_sheet


def photo() -> bytes:
    output = BytesIO()
    Image.new("RGB", (60, 80), "white").save(output, "JPEG")
    return output.getvalue()


class SheetCheckTests(unittest.TestCase):
    def check(self, words):
        with patch("app.services.sheet_check.pytesseract.image_to_string", return_value=words):
            return looks_like_sheet(photo())

    def test_form_words_are_recognised(self):
        self.assertTrue(self.check("Independent National Electoral Commission"))

    def test_campaign_poster_is_not_a_sheet(self):
        self.assertFalse(self.check("HAPPY NEW YEAR 2027 COORDINATOR PRESIDENTIAL NIGERIA DEMOCRACY CONGRESS"))

    def test_unreadable_server_raises_no_flag(self):
        with patch("app.services.sheet_check.pytesseract.image_to_string", side_effect=OSError):
            self.assertIsNone(looks_like_sheet(photo()))


if __name__ == "__main__":
    unittest.main()
