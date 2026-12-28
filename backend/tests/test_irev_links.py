import unittest
from app.services.irev_links import resolve_irev_link

class IrevLinkTests(unittest.TestCase):
    def test_known_links(self):
        a = resolve_irev_link("https://www.inecelectionresults.ng/elections/types/5f129a04df41d910dcdc1d51?type=gov")
        b = resolve_irev_link("https://www.inecelectionresults.ng/elections/6407de35ce35006e92182776/context")
        self.assertEqual(a["kind"], "election_type")
        self.assertEqual(a["scope"], "national election-type listing")
        self.assertEqual(b["identifier"], "6407de35ce35006e92182776")
        self.assertFalse(b["verified"])
    def test_future_identifier_is_not_hardcoded(self):
        a = resolve_irev_link("https://www.inecelectionresults.ng/elections/abcdef0123456789abcdef01/context?type=gov")
        self.assertEqual(a["election_type"], "gov")
    def test_rejects_untrusted_and_malformed(self):
        for url in ["https://evil.example/elections/abcdef0123456789abcdef01/context",
                    "http://www.inecelectionresults.ng/elections/abcdef0123456789abcdef01/context",
                    "https://www.inecelectionresults.ng@evil.example/elections/abcdef0123456789abcdef01/context",
                    "https://www.inecelectionresults.ng/elections/abcdef0123456789abcdef01/context?type=gov&type=senate",
                    "https://www.inecelectionresults.ng/elections/abcdef0123456789abcdef01/context#x"]:
            with self.subTest(url=url), self.assertRaises(ValueError):
                resolve_irev_link(url)
