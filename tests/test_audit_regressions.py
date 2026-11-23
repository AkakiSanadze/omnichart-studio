"""
Regression tests for full-project audit fixes (Phases 1-6).
Covers API security & validation, SQLite WAL/transactions/resets,
paper trade trailing SL & limit fills, and Yahoo/Prediction helpers.
"""

import importlib.util
import json
import os
import sys
import tempfile
import unittest

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from api._common import build_cors_headers, is_allowed_push_endpoint
from api.predictions import _clamp_pct, is_prediction_symbol, parse_prediction_symbol
from api.yahoo import _is_valid_symbol, _load_fundamentals_snapshot
from backend.database import (
    activate_pending_trade,
    add_watchlist_symbol,
    get_custom_dataset,
    get_custom_scripts,
    get_db_connection,
    get_paper_trades,
    get_watchlist,
    init_db,
    open_paper_trade,
    reset_studio_data,
    save_custom_dataset,
    save_custom_script,
    update_paper_trade_levels,
)


def _load_hyphenated_module(rel_path: str, name: str):
    full = os.path.join(BASE_DIR, rel_path)
    spec = importlib.util.spec_from_file_location(name, full)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class TestAuditRegressions(unittest.TestCase):
    def setUp(self):
        self.tmp_fd, self.tmp_db = tempfile.mkstemp(suffix=".db")
        init_db(self.tmp_db)

    def tearDown(self):
        os.close(self.tmp_fd)
        for ext in ("", "-wal", "-shm"):
            p = self.tmp_db + ext
            if os.path.exists(p):
                os.remove(p)

    def test_cors_allows_local_and_rejects_evil_origin(self):
        local_hdrs = dict(build_cors_headers({"HTTP_ORIGIN": "http://127.0.0.1:8788"}, "GET, POST, OPTIONS", restricted=True))
        self.assertEqual(local_hdrs.get("Access-Control-Allow-Origin"), "http://127.0.0.1:8788")

        evil_hdrs = dict(build_cors_headers({"HTTP_ORIGIN": "https://evil.example"}, "GET, POST, OPTIONS", restricted=True))
        self.assertNotIn("Access-Control-Allow-Origin", evil_hdrs)

    def test_push_send_fails_closed_without_config_and_checks_urls(self):
        push_send = _load_hyphenated_module("api/push-send.py", "api_push_send_test")
        old_users = os.environ.pop("PUSH_ALLOWED_GITHUB_USERS", None)
        old_priv = os.environ.pop("VAPID_PRIVATE_KEY", None)
        old_pywebpush = push_send.pywebpush
        try:
            # Verify fail-closed even when pywebpush is available if PUSH_ALLOWED_GITHUB_USERS is unset
            push_send.pywebpush = object()
            res_body, code = push_send._handle_push_send_data({"token": "tok", "subscriptions": []})
            self.assertEqual(code, 403)
            self.assertFalse(res_body.get("ok"))

            self.assertTrue(is_allowed_push_endpoint("https://fcm.googleapis.com/fcm/send/abc"))
            self.assertFalse(is_allowed_push_endpoint("https://169.254.169.254/latest"))
            self.assertFalse(is_allowed_push_endpoint("http://fcm.googleapis.com/insecure"))
            self.assertEqual(push_send._sanitize_push_url("/?sym=BTC"), "/?sym=BTC")
            self.assertEqual(push_send._sanitize_push_url("https://evil.example"), "/")
        finally:
            push_send.pywebpush = old_pywebpush
            if old_users is not None:
                os.environ["PUSH_ALLOWED_GITHUB_USERS"] = old_users
            if old_priv is not None:
                os.environ["VAPID_PRIVATE_KEY"] = old_priv

    def test_yahoo_and_prediction_validation(self):
        self.assertTrue(_is_valid_symbol("AAPL"))
        self.assertTrue(_is_valid_symbol("^GSPC"))
        self.assertTrue(_is_valid_symbol("EURUSD=X"))
        self.assertFalse(_is_valid_symbol("../../etc/passwd"))
        self.assertFalse(_is_valid_symbol("AAPL?crumb=bad"))
        self.assertFalse(_is_valid_symbol(""))

        snap = _load_fundamentals_snapshot()
        self.assertIsInstance(snap, dict)
        self.assertIn("AAPL", snap.get("stocks", {}))
        self.assertIn("macro_buffett", snap)

        self.assertTrue(is_prediction_symbol("POLY:fed-rate-cut"))
        self.assertTrue(is_prediction_symbol("KALSHI:KXBTC-25DEC"))
        self.assertFalse(is_prediction_symbol("POLY:../etc/passwd"))
        self.assertFalse(is_prediction_symbol("BTCUSDT"))
        venue, ident = parse_prediction_symbol("pm:us-election")
        self.assertEqual(venue, "POLY")
        self.assertEqual(ident, "us-election")
        self.assertEqual(_clamp_pct(-5.0), 0.01)
        self.assertEqual(_clamp_pct(140.0), 99.99)

    def test_sqlite_wal_unique_scripts_limit_fill_trailing_sl_and_reset(self):
        conn = get_db_connection(self.tmp_db)
        try:
            mode = conn.execute("PRAGMA journal_mode").fetchone()[0]
            self.assertEqual(str(mode).lower(), "wal")
        finally:
            conn.close()

        s1 = save_custom_script({"name": "Alpha Edge", "code": "plot(close);", "overlay": True}, self.tmp_db)
        s2 = save_custom_script({"name": "Beta Edge", "code": "plot(open);", "overlay": False}, self.tmp_db)
        with self.assertRaises(ValueError):
            save_custom_script({"id": s2["id"], "name": "Alpha Edge", "code": "plot(close);"}, self.tmp_db)
        all_names = [s["name"] for s in get_custom_scripts(self.tmp_db)]
        self.assertIn("Alpha Edge", all_names)
        self.assertGreaterEqual(len(all_names), 2)
        self.assertTrue(s1["id"] != s2["id"])

        # Limit trade activation recomputes qty at actual fill price
        lim = open_paper_trade(
            {
                "symbol": "BTCUSDT",
                "side": "LONG",
                "orderType": "LIMIT",
                "sizeUsd": 1000,
                "entryPrice": 50000,
                "slPrice": 48000,
                "tpPrice": 56000,
            },
            self.tmp_db,
        )
        self.assertEqual(lim["status"], "PENDING")
        ok_fill = activate_pending_trade(lim["id"], fill_price=49000, db_path=self.tmp_db)
        self.assertTrue(ok_fill)

        # Open LONG trailing SL above entry allowed only when allow_trailing=True
        with self.assertRaises(ValueError):
            update_paper_trade_levels(lim["id"], sl_price=50500, allow_trailing=False, db_path=self.tmp_db)
        self.assertTrue(update_paper_trade_levels(lim["id"], sl_price=50500, allow_trailing=True, db_path=self.tmp_db))

        trades = get_paper_trades(status="OPEN", db_path=self.tmp_db)
        filled = next(t for t in trades if t["id"] == lim["id"])
        self.assertAlmostEqual(filled["entry_price"], 49000.0)
        self.assertAlmostEqual(filled["qty"], 1000.0 / 49000.0, places=6)
        self.assertAlmostEqual(filled["sl_price"], 50500.0)

        # Custom dataset + reset cleanup
        save_custom_dataset(
            "MYCUSTOM",
            "1d",
            [{"time": 1700000000, "open": 10, "high": 12, "low": 9, "close": 11, "volume": 100}],
            "My Custom",
            self.tmp_db,
        )
        add_watchlist_symbol("MYCUSTOM", "My Custom", "CUSTOM", self.tmp_db)
        self.assertEqual(len(get_custom_dataset("MYCUSTOM", "1d", self.tmp_db)), 1)

        reset_studio_data(["datasets", "watchlist"], self.tmp_db)
        self.assertEqual(get_custom_dataset("MYCUSTOM", "1d", self.tmp_db), [])
        wl_syms = [w["symbol"] for w in get_watchlist(self.tmp_db)]
        self.assertNotIn("MYCUSTOM", wl_syms)
        self.assertGreater(len(wl_syms), 0)  # Default watchlist reseeded


if __name__ == "__main__":
    unittest.main(verbosity=2)
