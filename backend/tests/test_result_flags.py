import unittest

from app.services.result_flags import anomalies


class ResultFlagTests(unittest.TestCase):
    def test_reasons_carry_the_figures(self):
        found = anomalies(200, 150, 30, {"APC": 148, "NDC": 2})
        self.assertEqual([kind for kind, _, _ in found], ["high_rejection_rate", "dominant_party_share"])
        self.assertIn("30 of 200", found[0][2])
        self.assertIn("APC has 148 of 150", found[1][2])

    def test_ordinary_figures_are_not_flagged(self):
        self.assertEqual(anomalies(200, 180, 5, {"APC": 100, "NDC": 80}), [])


if __name__ == "__main__":
    unittest.main()
