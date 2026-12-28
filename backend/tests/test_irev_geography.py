import json
import unittest
from app.services.irev_geography import normalize_snapshot

class GeographyTests(unittest.TestCase):
    def snapshot(self):
        return {"state":"Rivers","lgas":[{"id":"l","name":"LGA","wards":[{"id":"w","name":"Ward","polling_units":[{"id":"p","name":"Unit","code":"30/18/07/001"}]}]}]}
    def test_counts(self):
        r=normalize_snapshot(json.dumps(self.snapshot()))
        self.assertEqual(r["counts"],{"lgas":1,"wards":1,"polling_units":1})
        self.assertFalse(r["persisted"])
    def test_wrong_state(self):
        d=self.snapshot(); d["state"]="Lagos"
        with self.assertRaises(ValueError): normalize_snapshot(json.dumps(d))
    def test_invalid_code(self):
        d=self.snapshot(); d["lgas"][0]["wards"][0]["polling_units"][0]["code"]="18/01/01/001"
        with self.assertRaises(ValueError): normalize_snapshot(json.dumps(d))
    def test_duplicate_id(self):
        d=self.snapshot(); d["lgas"].append(d["lgas"][0])
        with self.assertRaises(ValueError): normalize_snapshot(json.dumps(d))
    def test_missing_children(self):
        d=self.snapshot(); del d["lgas"][0]["wards"]
        with self.assertRaises(ValueError): normalize_snapshot(json.dumps(d))
