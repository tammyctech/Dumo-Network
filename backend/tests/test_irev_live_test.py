import json
import unittest

import httpx

from app.services.irev_live_test import run_test


class IrevLiveTestTests(unittest.TestCase):
    def test_counts_units_and_sheets(self):
        body = {"data": [
            {"polling_unit": {"pu_code": "A", "name": "Unit A"}, "document": {"url": "https://example.com/a.jpg"}},
            {"polling_unit": {"pu_code": "B", "name": "Unit B"}, "document": None},
        ]}
        result = run_test(transport=httpx.MockTransport(lambda request: httpx.Response(200, json=body)))
        self.assertTrue(result["recognised"])
        self.assertEqual((result["units"], result["with_sheet"]), (2, 1))
        self.assertEqual(json.loads(result["preview"]), body)

    def test_reports_a_block_without_retrying(self):
        calls = []

        def handler(request):
            calls.append(request)
            return httpx.Response(403, text="Access denied")

        result = run_test(transport=httpx.MockTransport(handler))
        self.assertEqual((result["status"], result["recognised"], len(calls)), (403, False, 1))

    def test_rejects_an_invalid_ward(self):
        with self.assertRaises(ValueError):
            run_test("../elections")


if __name__ == "__main__":
    unittest.main()
