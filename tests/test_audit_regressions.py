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
        self._old_db_env = os.environ.get("OMNICHART_DB_PATH")
        os.environ["OMNICHART_DB_PATH"] = self.tmp_db
        init_db(self.tmp_db)

    def tearDown(self):
        if self._old_db_env is None:
            os.environ.pop("OMNICHART_DB_PATH", None)
        else:
            os.environ["OMNICHART_DB_PATH"] = self._old_db_env
        os.close(self.tmp_fd)
        for ext in ("", "-wal", "-shm"):
            p = self.tmp_db + ext
            if os.path.exists(p):
                os.remove(p)

    def test_cors_allows_local_and_rejects_evil_origin(self):
        old_vercel = os.environ.pop("VERCEL", None)
        old_vercel_env = os.environ.pop("VERCEL_ENV", None)
        try:
            local_hdrs = dict(build_cors_headers({"HTTP_ORIGIN": "http://127.0.0.1:8788"}, "GET, POST, OPTIONS", restricted=True))
            self.assertEqual(local_hdrs.get("Access-Control-Allow-Origin"), "http://127.0.0.1:8788")

            evil_hdrs = dict(build_cors_headers({"HTTP_ORIGIN": "https://evil.example"}, "GET, POST, OPTIONS", restricted=True))
            self.assertNotIn("Access-Control-Allow-Origin", evil_hdrs)

            # Production Vercel blocks localhost unless explicitly allowlisted
            os.environ["VERCEL_ENV"] = "production"
            prod_local_hdrs = dict(build_cors_headers({"HTTP_ORIGIN": "http://127.0.0.1:8788"}, "GET, POST, OPTIONS", restricted=True))
            self.assertNotIn("Access-Control-Allow-Origin", prod_local_hdrs)
        finally:
            if old_vercel is not None:
                os.environ["VERCEL"] = old_vercel
            else:
                os.environ.pop("VERCEL", None)
            if old_vercel_env is not None:
                os.environ["VERCEL_ENV"] = old_vercel_env
            else:
                os.environ.pop("VERCEL_ENV", None)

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
        self.assertIn("SPCX", wl_syms)
        self.assertIn("ANT", wl_syms)

    def test_proportional_sl_tp_on_gap_fill_and_clean_replace_backup(self):
        from backend.database import (
            add_alert,
            get_alerts,
            get_drawings,
            import_full_backup,
            save_drawing,
        )
        # LONG limit entry at 100 with 10% SL (90) and 20% TP (120), filled at gap-down 80 -> invalid SL scales to 72, valid TP stays 120
        lim_long = open_paper_trade(
            {"symbol": "ETHUSDT", "side": "LONG", "orderType": "LIMIT", "sizeUsd": 1000, "entryPrice": 100, "slPrice": 90, "tpPrice": 120},
            self.tmp_db,
        )
        self.assertTrue(activate_pending_trade(lim_long["id"], fill_price=80, db_path=self.tmp_db))
        filled_long = next(t for t in get_paper_trades(status="OPEN", db_path=self.tmp_db) if t["id"] == lim_long["id"])
        self.assertAlmostEqual(filled_long["entry_price"], 80.0)
        self.assertAlmostEqual(filled_long["sl_price"], 72.0, places=4)
        self.assertAlmostEqual(filled_long["tp_price"], 120.0, places=4)

        # LONG limit gap-up past TP (130 >= 120): invalidated TP scales proportionally to 156, valid SL stays 90
        lim_long_tp = open_paper_trade(
            {"symbol": "ETHUSDT", "side": "LONG", "orderType": "LIMIT", "sizeUsd": 1000, "entryPrice": 100, "slPrice": 90, "tpPrice": 120},
            self.tmp_db,
        )
        self.assertTrue(activate_pending_trade(lim_long_tp["id"], fill_price=130, db_path=self.tmp_db))
        filled_tp = next(t for t in get_paper_trades(status="OPEN", db_path=self.tmp_db) if t["id"] == lim_long_tp["id"])
        self.assertAlmostEqual(filled_tp["tp_price"], 156.0, places=4)
        self.assertAlmostEqual(filled_tp["sl_price"], 90.0, places=4)

        # SHORT limit entry at 100 with 10% SL (110) and 20% TP (80), filled at gap-up 120 -> SL scales to 132, valid TP stays 80
        lim_short = open_paper_trade(
            {"symbol": "SOLUSDT", "side": "SHORT", "orderType": "LIMIT", "sizeUsd": 500, "entryPrice": 100, "slPrice": 110, "tpPrice": 80},
            self.tmp_db,
        )
        self.assertTrue(activate_pending_trade(lim_short["id"], fill_price=120, db_path=self.tmp_db))
        filled_short = next(t for t in get_paper_trades(status="OPEN", db_path=self.tmp_db) if t["id"] == lim_short["id"])
        self.assertAlmostEqual(filled_short["entry_price"], 120.0)
        self.assertAlmostEqual(filled_short["sl_price"], 132.0, places=4)
        self.assertAlmostEqual(filled_short["tp_price"], 80.0, places=4)

        # Clean Replace in import_full_backup removes stale local drawings/alerts/scripts
        save_drawing({"id": "drw_stale", "symbol": "BTCUSDT", "toolType": "horizontal", "points": [{"price": 10}]}, self.tmp_db)
        add_alert({"symbol": "BTCUSDT", "condition": "CROSS_ABOVE", "targetPrice": 99999}, self.tmp_db)
        import_full_backup({
            "drawings": [{"id": "drw_clean", "symbol": "BTCUSDT", "toolType": "horizontal", "points": [{"price": 20}]}],
            "alerts": [],
            "custom_scripts": [],
        }, db_path=self.tmp_db)
        drw_ids = [d["id"] for d in get_drawings("BTCUSDT", self.tmp_db)]
        self.assertEqual(drw_ids, ["drw_clean"])
        self.assertEqual(get_alerts(db_path=self.tmp_db), [])

    def test_predictions_confluence_tf_routing_and_cli_controls(self):
        from unittest.mock import patch
        from api import predictions as pred_api
        from backend import cli, database as db

        # 1. Prediction confluence endpoint returns 200 JSON cleanly
        with patch.object(pred_api, "get_prediction_confluence", return_value={"ok": True, "symbol": "BTCUSDT", "events": []}):
            status_holder = {}
            def _sr(st, hdrs): status_holder["status"] = st
            body = b"".join(pred_api.app({
                "REQUEST_METHOD": "GET",
                "PATH_INFO": "/api/predictions",
                "QUERY_STRING": "action=confluence&symbol=BTCUSDT",
            }, _sr))
            self.assertEqual(status_holder["status"], "200 OK")
            self.assertEqual(json.loads(body.decode("utf-8"))["symbol"], "BTCUSDT")

        # 2. POLY: 1M (1 Month) vs 1m (1 Minute) distinct timeframe routing
        seen_urls = []
        def _fake_clob(url, timeout=7.0):
            seen_urls.append(url)
            if "clob" in url or "prices-history" in url:
                return {"history": [{"t": 1700000000, "p": 0.50}, {"t": 1700003600, "p": 0.52}]}
            return {}
        fake_meta = {"symbol": "POLY:fed-rate-cut", "clobTokenId": "tok_123", "yesPct": 52.0}
        with patch.object(pred_api, "fetch_prediction_market_meta", return_value=fake_meta), \
             patch.object(pred_api, "_http_get_json", side_effect=_fake_clob):
            pred_api.fetch_prediction_klines("POLY:fed-rate-cut", interval="1M", limit=50)
            pred_api.fetch_prediction_klines("POLY:fed-rate-cut", interval="1m", limit=50)
        self.assertEqual(len(seen_urls), 2)
        self.assertIn("interval=max", seen_urls[0])
        self.assertIn("interval=1d", seen_urls[1])

        # 3. SPCX & ANT present in bundled snapshot
        snap = _load_fundamentals_snapshot()
        self.assertIn("SPCX", snap.get("stocks", {}))
        self.assertIn("ANT", snap.get("stocks", {}))

        # 4. CLI VOLUME toggle & exact indicator default params with isolated OMNICHART_DB_PATH
        old_db_env = os.environ.get("OMNICHART_DB_PATH")
        os.environ["OMNICHART_DB_PATH"] = self.tmp_db
        try:
            with patch.object(cli, "send_browser_command", return_value=False), \
                 patch.object(cli, "server_request", return_value=None):
                cli.cmd_chart(cli.argparse.Namespace(chart_action="indicator", indicator_type="VOLUME", off=True, pane=0))
                cli.cmd_chart(cli.argparse.Namespace(chart_action="indicator", indicator_type="GAUSSIAN", off=False, pane=0))
                cli.cmd_chart(cli.argparse.Namespace(chart_action="indicator", indicator_type="RSI", off=False, pane=0))
            ws = db.get_workspaces(self.tmp_db)[0]
            pane0 = ws["panes"][0]
            self.assertFalse(pane0.get("showVolume", True))
            inds = {i["type"]: i for i in pane0.get("indicators", []) if isinstance(i, dict)}
            self.assertIn("GAUSSIAN", inds)
            self.assertEqual(inds["GAUSSIAN"].get("params", {}).get("period"), 144)
            self.assertIn("RSI", inds)
            self.assertEqual(inds["RSI"].get("params", {}).get("length"), 14)

            # 5. CLI HTTP-first routing when local server is online (does not hit offline SQLite)
            http_calls = []
            def _fake_server_req(path, method="GET", data=None, timeout=3.0):
                http_calls.append((method, path, data))
                return {"id": 42, "symbol": "BTCUSDT", "condition": "CROSS_ABOVE", "target_price": 99000.0, "active": 1}
            with patch.object(cli, "server_request", side_effect=_fake_server_req), \
                 patch.object(cli, "send_browser_command", return_value=True), \
                 patch.object(cli, "add_alert", side_effect=AssertionError("Should not fall back to SQLite when HTTP succeeds")):
                cli.cmd_alert(cli.argparse.Namespace(
                    alert_action="add", symbol="BTCUSDT", condition="CROSS_ABOVE",
                    price=99000.0, message="HTTP Test", tf="1h", repeat="ONCE", json=True
                ))
            self.assertEqual(len(http_calls), 1)
            self.assertEqual(http_calls[0][0], "POST")
            self.assertEqual(http_calls[0][1], "/api/alerts")
        finally:
            if old_db_env is None:
                os.environ.pop("OMNICHART_DB_PATH", None)
            else:
                os.environ["OMNICHART_DB_PATH"] = old_db_env


if __name__ == "__main__":
    unittest.main(verbosity=2)
