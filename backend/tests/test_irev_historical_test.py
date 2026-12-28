import unittest

from app.services.irev_historical_test import ELECTION_ID, run


def unit(code, parties=None, status="transcribed"):
    row = {"code": code, "status": status}
    if status == "transcribed":
        row.update(parties=parties, source="manual test fixture")
    return row


class HistoricalReplayTests(unittest.TestCase):
    def test_totals_zero_and_unavailable(self):
        result = run({"election_id": ELECTION_ID, "units": [
            unit("30/01/01/001", {"PDP": 10, "APC": 0}),
            unit("30/01/01/002", {"PDP": 5, "APC": 2}),
            unit("30/01/01/003", status="unavailable")]})
        self.assertEqual(result["party_totals"], {"PDP": 15, "APC": 2})
        self.assertEqual(result["counted"], 2)
        self.assertEqual(result["unavailable"], 1)
        self.assertIsNone(result["units"][2]["parties"])
        self.assertFalse(result["official"])
        self.assertFalse(result["persisted"])

    def test_duplicate_rejected(self):
        row = unit("30/01/01/001", {"PDP": 1})
        with self.assertRaises(ValueError):
            run({"election_id": ELECTION_ID, "units": [row, row]})

    def test_wrong_election_rejected(self):
        with self.assertRaises(ValueError):
            run({"election_id": "other", "units": []})

    def test_invalid_votes_rejected(self):
        for value in (-1, True, 1.5, "12"):
            with self.subTest(value=value), self.assertRaises(ValueError):
                run({"election_id": ELECTION_ID,
                     "units": [unit("30/01/01/001", {"PDP": value})]})

    def test_unavailable_votes_rejected(self):
        with self.assertRaises(ValueError):
            run({"election_id": ELECTION_ID, "units": [
                {"code": "30/01/01/001", "status": "unavailable", "parties": {"PDP": 0}}]})

    def test_missing_source_rejected(self):
        with self.assertRaises(ValueError):
            run({"election_id": ELECTION_ID, "units": [
                {"code": "30/01/01/001", "status": "transcribed", "parties": {"PDP": 1}}]})


if __name__ == "__main__":
    unittest.main()
