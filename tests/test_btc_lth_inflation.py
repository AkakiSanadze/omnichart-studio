import os
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

import backend.database as db
import backend.market_data as md
import backend.cli as cli
import api.onchain as onchain_api


def _make_sample_daily_points(days=400, accum_per_day=1500.0, tail_distrib_days=0):
    base_ts = 1700006400
    lth = 15_000_000.0
    supply = 19_800_000.0
    issued = 450.0
    pts = []
    for d in range(days):
        if d > 0:
            if tail_distrib_days > 0 and d >= days - tail_distrib_days:
                lth -= 4000.0
            else:
                lth += accum_per_day
            supply += issued
        pts.append({
            "time": base_ts + d * 86400,
            "date": f"2024-01-{d:03d}",
            "lthSupply": lth,
            "supplyCurrent": supply,
            "btcIssued": issued,
        })
    return pts


class TestBtcLthInflation(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
        self.tmp.close()
        self.db_path = self.tmp.name
        db.init_db(self.db_path)
        with md._CACHE_LOCK:
            md._CACHE.clear()

    def tearDown(self):
        try:
            os.unlink(self.db_path)
        except OSError:
            pass

    def test_onchain_cache_roundtrip(self):
        self.assertIsNone(db.get_onchain_cache("missing_key", db_path=self.db_path))
        db.set_onchain_cache("btc_lth_test", {"points": [1, 2, 3]}, source="TEST", updated_ts=12345, db_path=self.db_path)
        cached = db.get_onchain_cache("btc_lth_test", db_path=self.db_path)
        self.assertIsNotNone(cached)
        self.assertEqual(cached["payload"], {"points": [1, 2, 3]})
        self.assertEqual(cached["source"], "TEST")
        self.assertEqual(cached["updatedTs"], 12345)

        # Upsert updates existing row
        db.set_onchain_cache("btc_lth_test", {"points": [4, 5]}, source="TEST2", updated_ts=67890, db_path=self.db_path)
        updated = db.get_onchain_cache("btc_lth_test", db_path=self.db_path)
        self.assertEqual(updated["payload"], {"points": [4, 5]})
        self.assertEqual(updated["source"], "TEST2")

    def test_compute_metrics_accumulation_and_distribution(self):
        # Accumulation: +1500 BTC/day -> +547,500 BTC/yr -> inverted ~ -2.74% vs nominal ~0.82% -> net < 0
        accum_pts = _make_sample_daily_points(days=400, accum_per_day=1500.0)
        res_acc = md.compute_btc_lth_inflation_metrics(accum_pts, smooth_days=365, nominal_sma_days=7)
        self.assertEqual(len(res_acc["points"]), 400)
        self.assertIsNone(res_acc["points"][10]["lthMarketInflationPct"])
        last_acc = res_acc["points"][-1]
        self.assertAlmostEqual(last_acc["nominalInflationPct"], (450.0 * 365.0 / last_acc["supplyCurrent"]) * 100.0, places=3)
        self.assertLess(last_acc["lthAccumRatePct"], -2.0)
        self.assertLess(last_acc["lthMarketInflationPct"], 0.0)
        self.assertEqual(res_acc["summary"]["regime"], "NET_DEFLATION_ACCUMULATION")

        # Distribution: -4000 BTC/day for 365 days -> positive LTH accum rate -> LTH Market Inflation > Nominal
        dist_pts = _make_sample_daily_points(days=400, accum_per_day=-4000.0)
        res_dist = md.compute_btc_lth_inflation_metrics(dist_pts, smooth_days=365, nominal_sma_days=7)
        last_dist = res_dist["points"][-1]
        self.assertGreater(last_dist["lthAccumRatePct"], 5.0)
        self.assertGreater(last_dist["lthMarketInflationPct"], last_dist["nominalInflationPct"])
        self.assertEqual(res_dist["summary"]["regime"], "LTH_DISTRIBUTION")

    def test_sqlite_caching_and_stale_fallback(self):
        sample_pts = _make_sample_daily_points(days=400, accum_per_day=1200.0)
        with patch("backend.market_data._fetch_bgeometrics_lth_daily", return_value=sample_pts) as mock_fetch:
            res1 = md.get_btc_lth_inflation(force_refresh=False, smooth_days=365, db_path=self.db_path)
            self.assertTrue(res1["ok"])
            self.assertEqual(res1["source"], "BGEOMETRICS")
            self.assertFalse(res1["stale"])
            self.assertEqual(res1["count"], 400)
            self.assertEqual(mock_fetch.call_count, 1)

            # Clear in-memory cache to verify SQLite cache prevents another upstream fetch
            with md._CACHE_LOCK:
                md._CACHE.clear()
            res2 = md.get_btc_lth_inflation(force_refresh=False, smooth_days=90, db_path=self.db_path)
            self.assertTrue(res2["ok"])
            self.assertEqual(res2["source"], "BGEOMETRICS_CACHE")
            self.assertEqual(res2["smoothDays"], 90)
            self.assertEqual(mock_fetch.call_count, 1)

        # Simulate expired cache + upstream failure -> stale cache fallback
        with md._CACHE_LOCK:
            md._CACHE.clear()
        db.set_onchain_cache(
            md._ONCHAIN_LTH_CACHE_KEY,
            {"points": sample_pts},
            source="BGEOMETRICS",
            updated_ts=int(time.time()) - (md._ONCHAIN_LTH_TTL_SEC + 60),
            db_path=self.db_path,
        )
        with patch("backend.market_data._fetch_bgeometrics_lth_daily", side_effect=RuntimeError("HTTP 429")):
            res3 = md.get_btc_lth_inflation(force_refresh=False, smooth_days=365, db_path=self.db_path)
            self.assertTrue(res3["ok"])
            self.assertTrue(res3["stale"])
            self.assertEqual(res3["source"], "BGEOMETRICS_STALE_CACHE")
            self.assertIn("429", res3["warning"])

    def test_unavailable_without_cache(self):
        with patch("backend.market_data._fetch_bgeometrics_lth_daily", side_effect=RuntimeError("offline")):
            res = md.get_btc_lth_inflation(force_refresh=True, db_path=self.db_path, allow_snapshot=False)
            self.assertFalse(res["ok"])
            self.assertEqual(res["source"], "UNAVAILABLE")
            self.assertEqual(res["points"], [])

    def test_snapshot_fallback_and_vercel_wsgi(self):
        # When live fails & no DB cache exists, allow_snapshot=True falls back to web/data/btc_lth_daily.json
        with patch("backend.market_data._fetch_bgeometrics_lth_daily", side_effect=RuntimeError("HTTP 429")):
            res = md.get_btc_lth_inflation(force_refresh=True, db_path=self.db_path, allow_snapshot=True)
            self.assertTrue(res["ok"])
            self.assertEqual(res["source"], "BGEOMETRICS_SNAPSHOT")
            self.assertGreater(res["count"], 1000)

        # Vercel WSGI endpoint api/onchain.py returns 200 JSON even under 429 via snapshot fallback
        onchain_api._CACHE_DATA = None
        onchain_api._CACHE_TS = 0.0
        captured = {}

        def start_resp(status, headers):
            captured["status"] = status
            captured["headers"] = dict(headers)

        with patch("api.onchain._fetch_live_bgeometrics", side_effect=RuntimeError("HTTP 429")):
            body_chunks = onchain_api.app({"REQUEST_METHOD": "GET", "QUERY_STRING": ""}, start_resp)
        self.assertTrue(captured["status"].startswith("200"))
        import json
        payload = json.loads(b"".join(body_chunks).decode("utf-8"))
        self.assertTrue(payload["ok"])
        self.assertEqual(payload["source"], "BGEOMETRICS_SNAPSHOT")
        self.assertGreater(payload["count"], 1000)

    def test_cli_indicator_toggle_subpane(self):
        # Ensure BTC_LTH_INFLATION is treated as subpane in CLI
        orig_env = os.environ.get("OMNICHART_DB_PATH")
        try:
            os.environ["OMNICHART_DB_PATH"] = self.db_path
            with patch("backend.cli.send_browser_command", return_value=False):
                args = type("Args", (), {
                    "chart_action": "indicator",
                    "indicator_type": "BTC_LTH_INFLATION",
                    "off": False,
                    "pane": 0,
                })()
                cli.cmd_chart(args)
            ws = db.get_workspaces(db_path=self.db_path)
            active_ws = next((w for w in ws if w.get("isActive")), ws[0])
            inds = active_ws["panes"][0]["indicators"]
            lth_ind = next((i for i in inds if i.get("type") == "BTC_LTH_INFLATION"), None)
            self.assertIsNotNone(lth_ind)
            self.assertFalse(lth_ind["overlay"])
            self.assertTrue(lth_ind["enabled"])
            self.assertEqual(lth_ind["params"]["smoothDays"], 365)
        finally:
            if orig_env is None:
                os.environ.pop("OMNICHART_DB_PATH", None)
            else:
                os.environ["OMNICHART_DB_PATH"] = orig_env


if __name__ == "__main__":
    unittest.main()
