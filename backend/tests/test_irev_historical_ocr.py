import unittest

from app.services.irev_historical_ocr import ELECTION_ID, extract_historical_sheet


class HistoricalOcrTests(unittest.TestCase):
    def test_rejects_other_election(self):
        with self.assertRaises(ValueError):
            extract_historical_sheet(b"not an image", "000000000000000000000000")

    def test_rejects_empty_image(self):
        with self.assertRaises(ValueError):
            extract_historical_sheet(b"", ELECTION_ID)

    def test_rejects_oversized_image(self):
        with self.assertRaises(ValueError):
            extract_historical_sheet(b"x" * (5 * 1024 * 1024 + 1), ELECTION_ID)

    def test_rejects_invalid_image(self):
        with self.assertRaises(Exception):
            extract_historical_sheet(b"not a valid image", ELECTION_ID)


if __name__ == "__main__":
    unittest.main()
