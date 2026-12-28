import unittest
from app.services.irev_postgres_store import normalize_key, counts


class StoreValidationTests(unittest.TestCase):
    def test_normalizes_key(self):
        self.assertEqual(normalize_key("A"*24, " ward "), ("a"*24, "ward"))

    def test_invalid_key(self):
        with self.assertRaises(ValueError):
            normalize_key("bad", "ward")

    def test_counts(self):
        self.assertEqual(counts({"records": [{"status": "uploaded"},
            {"status": "unknown"}, {"status": "uploaded"}]}), (2, 0, 1))

    def test_invalid_status(self):
        with self.assertRaises(ValueError):
            counts({"records": [{"status": "invented"}]})


if __name__ == "__main__":
    unittest.main()
