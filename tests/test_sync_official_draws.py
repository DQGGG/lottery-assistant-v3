import json
import tempfile
import unittest
from pathlib import Path

from tools.sync_official_draws import map_draw, sync_one


class SyncOfficialDrawsTests(unittest.TestCase):
    def test_maps_ssq_and_dlt_to_legacy_schemas(self):
        ssq = map_draw({
            "lottery": "ssq", "issue": "2026143", "date": "2026-12-13",
            "front": [30, 7, 27, 15, 21, 17], "back": [14],
        })
        self.assertEqual(ssq["reds"], [7, 15, 17, 21, 27, 30])
        self.assertEqual(ssq["blue"], 14)
        dlt = map_draw({
            "lottery": "dlt", "issue": "26142", "date": "2026-12-12",
            "front": [35, 13, 31, 23, 28], "back": [9, 3],
        })
        self.assertEqual(dlt["front"], [13, 23, 28, 31, 35])
        self.assertEqual(dlt["back"], [3, 9])

    def test_sync_adds_new_latest_ssq_draw_and_js_file(self):
        payload = {
            "meta": {"sourceStatus": {"ssq": "ok"}},
            "draws": [{
                "lottery": "ssq", "issue": "2026143", "date": "2026-12-13",
                "front": [7, 15, 17, 21, 27, 30], "back": [14],
                "source": "中国福利彩票官网",
            }],
        }
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "draws.json"
            path.write_text(json.dumps({"meta": {}, "draws": []}), encoding="utf-8")
            result = sync_one(payload, "ssq", 30, path)
            saved = json.loads(path.read_text(encoding="utf-8"))
            self.assertTrue(result["changed"])
            self.assertEqual(saved["draws"][-1]["issue"], "2026143")
            self.assertIn("中国福利彩票官网", saved["meta"]["source"])
            self.assertTrue(path.with_name("draws.js").exists())

    def test_unavailable_source_is_not_synced(self):
        payload = {
            "meta": {"sourceStatus": {"dlt": "暂不可用，保留已有记录并在下次调度重试"}},
            "draws": [{
                "lottery": "dlt", "issue": "26142", "date": "2026-12-12",
                "front": [13, 23, 28, 31, 35], "back": [3, 9],
                "source": "旧记录",
            }],
        }
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "dlt-draws.json"
            path.write_text(json.dumps({"meta": {}, "draws": []}), encoding="utf-8")
            result = sync_one(payload, "dlt", 30, path)
            self.assertEqual(result["status"], "skipped-unavailable")
            self.assertEqual(json.loads(path.read_text(encoding="utf-8"))["draws"], [])

    def test_missing_source_status_is_not_synced(self):
        payload = {
            "meta": {},
            "draws": [{
                "lottery": "ssq", "issue": "2026143", "date": "2026-12-13",
                "front": [7, 15, 17, 21, 27, 30], "back": [14],
                "source": "未确认来源",
            }],
        }
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "draws.json"
            original = {"meta": {}, "draws": []}
            path.write_text(json.dumps(original), encoding="utf-8")
            result = sync_one(payload, "ssq", 30, path)
            self.assertEqual(result["status"], "skipped-unavailable")
            self.assertEqual(json.loads(path.read_text(encoding="utf-8")), original)
            self.assertFalse(path.with_name("draws.js").exists())

    def test_unknown_source_status_is_not_synced(self):
        payload = {
            "meta": {"sourceStatus": {"dlt": "unknown"}},
            "draws": [{
                "lottery": "dlt", "issue": "26142", "date": "2026-12-12",
                "front": [13, 23, 28, 31, 35], "back": [3, 9],
                "source": "未确认来源",
            }],
        }
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "dlt-draws.json"
            original = {"meta": {}, "draws": []}
            path.write_text(json.dumps(original), encoding="utf-8")
            result = sync_one(payload, "dlt", 30, path)
            self.assertEqual(result["status"], "skipped-unavailable")
            self.assertEqual(json.loads(path.read_text(encoding="utf-8")), original)

    def test_invalid_official_record_is_rejected(self):
        with self.assertRaises(ValueError):
            map_draw({
                "lottery": "ssq", "issue": "2026143", "date": "2026-12-13",
                "front": [1, 1, 2, 3, 4, 5], "back": [14],
            })


if __name__ == "__main__":
    unittest.main()
