"""
OmniChart Studio - Automated Verification & Test Suite
Covers Database CRUD, Market Data Engine, CSV Import,
Paper Trading PnL Math, and HTTP Server Endpoints.
"""

import os
import sys
import unittest
import tempfile
import json

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from backend.database import (
    init_db, get_db_connection, get_workspaces, save_workspace,
    get_drawings, save_drawing, delete_drawing,
    get_custom_scripts, save_custom_script,
    get_paper_trades, open_paper_trade, update_paper_trade_levels, close_paper_trade,
    get_alerts, add_alert, mark_alert_triggered,
    get_watchlist, add_watchlist_symbol, remove_watchlist_symbol,
    save_custom_dataset, get_custom_dataset
)
from backend.market_data import (
    parse_imported_candles, generate_synthetic_klines, _analyze_orderbook
)


class TestOmniChartStudio(unittest.TestCase):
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

    # 1. Database & Workspaces
    def test_database_init_and_workspaces(self):
        workspaces = get_workspaces(self.tmp_db)
        self.assertGreaterEqual(len(workspaces), 1)
        self.assertTrue(workspaces[0]["isActive"])

        # Save new workspace
        new_ws = save_workspace({
            "name": "Triple Screen Scalper",
            "layout": "2x1",
            "syncCrosshair": True,
            "syncSymbol": True,
            "isActive": True
        }, db_path=self.tmp_db)
        self.assertIsNotNone(new_ws.get("id"))

        updated_list = get_workspaces(self.tmp_db)
        self.assertEqual(updated_list[0]["name"], "Triple Screen Scalper")
        self.assertTrue(updated_list[0]["isActive"])

    def test_watchlist_versioned_seed_and_deletion_persistence(self):
        conn = get_db_connection(self.tmp_db)
        try:
            ver_row = conn.execute("SELECT value FROM app_meta WHERE key = 'watchlist_seed_version'").fetchone()
            self.assertIsNotNone(ver_row)
            self.assertEqual(ver_row[0], "7")
        finally:
            conn.close()

        # Initial watchlist should contain default items including GEL forex pairs & SPCX/ANT
        syms_before = [item["symbol"] for item in get_watchlist(self.tmp_db)]
        self.assertIn("VVVUSDT", syms_before)
        self.assertIn("ATOMUSDT", syms_before)
        self.assertIn("SI=F", syms_before)
        self.assertIn("ZW=F", syms_before)
        self.assertIn("BGEO.L", syms_before)
        self.assertIn("TBCG.L", syms_before)
        self.assertIn("AMZN", syms_before)
        self.assertIn("BABA", syms_before)
        self.assertIn("SMCI", syms_before)
        self.assertIn("VRT", syms_before)
        self.assertIn("BILI", syms_before)
        self.assertIn("SPCX", syms_before)
        self.assertIn("ANT", syms_before)
        self.assertIn("USDGEL=X", syms_before)
        self.assertIn("EURGEL=X", syms_before)
        self.assertIn("GBPGEL=X", syms_before)
        self.assertIn("TRYGEL=X", syms_before)
        self.assertIn("RUBGEL=X", syms_before)
        self.assertIn("AZNGEL=X", syms_before)
        self.assertIn("AMDGEL=X", syms_before)
        self.assertIn("GELUSD=X", syms_before)

        # Remove default symbols
        self.assertTrue(remove_watchlist_symbol("VVVUSDT", db_path=self.tmp_db))
        self.assertTrue(remove_watchlist_symbol("ATOMUSDT", db_path=self.tmp_db))

        syms_deleted = [item["symbol"] for item in get_watchlist(self.tmp_db)]
        self.assertNotIn("VVVUSDT", syms_deleted)
        self.assertNotIn("ATOMUSDT", syms_deleted)

        # Re-running init_db must respect watchlist_seed_version and not re-inject deleted symbols
        init_db(self.tmp_db)
        syms_after_reinit = [item["symbol"] for item in get_watchlist(self.tmp_db)]
        self.assertNotIn("VVVUSDT", syms_after_reinit)
        self.assertNotIn("ATOMUSDT", syms_after_reinit)

    # 2. Vector Drawings CRUD
    def test_drawings_crud(self):
        save_drawing({
            "id": "drw_test_fib_1",
            "symbol": "BTCUSDT",
            "toolType": "fib",
            "points": [{"barIndex": 10, "price": 60000}, {"barIndex": 25, "price": 68000}],
            "style": {"color": "#3b82f6"}
        }, db_path=self.tmp_db)

        drws = get_drawings("BTCUSDT", db_path=self.tmp_db)
        self.assertEqual(len(drws), 1)
        self.assertEqual(drws[0]["toolType"], "fib")
        self.assertEqual(drws[0]["points"][1]["price"], 68000)

        # Delete by symbol
        deleted = delete_drawing(symbol="BTCUSDT", db_path=self.tmp_db)
        self.assertEqual(deleted, 1)
        self.assertEqual(len(get_drawings("BTCUSDT", db_path=self.tmp_db)), 0)

    # 3. Custom Scripts CRUD
    def test_custom_scripts_crud(self):
        scripts = get_custom_scripts(self.tmp_db)
        self.assertGreaterEqual(len(scripts), 1)

        saved = save_custom_script({
            "name": "Hull Moving Average (HMA)",
            "overlay": True,
            "code": "const h = wma(close, 16); plot(h);",
            "params": {"length": 16}
        }, db_path=self.tmp_db)
        self.assertIsNotNone(saved["id"])

        all_scripts = get_custom_scripts(self.tmp_db)
        hma_script = next(s for s in all_scripts if s["name"] == "Hull Moving Average (HMA)")
        self.assertTrue(hma_script["overlay"])
        self.assertIn("wma", hma_script["code"])

    # 4. Paper Trading Lifecycle & PnL Math
    def test_paper_trading_long_and_short(self):
        # Open LONG trade: Entry 60,000, Size $12,000 -> 0.2 BTC
        trade = open_paper_trade({
            "symbol": "BTCUSDT",
            "side": "LONG",
            "entryPrice": 60000.0,
            "sizeUsd": 12000.0,
            "slPrice": 58000.0,
            "tpPrice": 66000.0
        }, db_path=self.tmp_db)
        trade_id = trade["id"]

        trades = get_paper_trades("BTCUSDT", status="OPEN", db_path=self.tmp_db)
        self.assertEqual(len(trades), 1)
        self.assertEqual(trades[0]["qty"], 0.2)

        # Update SL to breakeven
        ok = update_paper_trade_levels(trade_id, sl_price=60000.0, db_path=self.tmp_db)
        self.assertTrue(ok)

        # Close trade at TP 66,000 -> PnL: (66,000 - 60,000) * 0.2 = $1,200
        closed = close_paper_trade(trade_id, exit_price=66000.0, reason="TP Hit", db_path=self.tmp_db)
        self.assertEqual(closed["realized_pnl"], 1200.0)

        open_left = get_paper_trades("BTCUSDT", status="OPEN", db_path=self.tmp_db)
        self.assertEqual(len(open_left), 0)

        # Open SHORT trade: Entry 100, Size $1,000 -> 10 units. Exit at 90 -> PnL +$100
        short_t = open_paper_trade({
            "symbol": "SOLUSDT",
            "side": "SHORT",
            "entryPrice": 100.0,
            "sizeUsd": 1000.0
        }, db_path=self.tmp_db)
        closed_short = close_paper_trade(short_t["id"], exit_price=90.0, reason="Target Reached", db_path=self.tmp_db)
        self.assertEqual(closed_short["realized_pnl"], 100.0)

    # 5. Price Alerts
    def test_alerts_trigger(self):
        alert = add_alert({
            "symbol": "BTCUSDT",
            "condition": "CROSS_ABOVE",
            "targetPrice": 75000.0,
            "message": "Breakout above 75k"
        }, db_path=self.tmp_db)

        alerts = get_alerts("BTCUSDT", db_path=self.tmp_db)
        self.assertEqual(len(alerts), 1)
        self.assertEqual(alerts[0]["target_price"], 75000.0)
        self.assertEqual(alerts[0]["active"], 1)

        ok = mark_alert_triggered(alert["id"], db_path=self.tmp_db)
        self.assertTrue(ok)
        alerts_after = get_alerts("BTCUSDT", db_path=self.tmp_db)
        self.assertEqual(alerts_after[0]["active"], 0)
        self.assertEqual(alerts_after[0]["triggered"], 1)

    # 5b. Smart Alerts 2.0 (Indicators & Repeat Mode)
    def test_smart_alerts_indicator_and_repeat(self):
        # Create an indicator alert with REPEAT mode
        rsi_alert = add_alert({
            "symbol": "ETHUSDT",
            "condition": "RSI_ABOVE",
            "targetPrice": 70.0,
            "message": "ETH RSI > 70 Overbought",
            "alertType": "INDICATOR",
            "repeatMode": "REPEAT",
            "cooldownSec": 30,
            "config": {"rsiPeriod": 14}
        }, db_path=self.tmp_db)

        self.assertEqual(rsi_alert["repeat_mode"], "REPEAT")
        self.assertEqual(rsi_alert["alert_type"], "INDICATOR")
        self.assertEqual(rsi_alert["cooldown_sec"], 30)

        # First trigger
        ok1 = mark_alert_triggered(rsi_alert["id"], db_path=self.tmp_db)
        self.assertTrue(ok1)
        al1 = get_alerts("ETHUSDT", db_path=self.tmp_db)[0]
        self.assertEqual(al1["active"], 1)  # Stays active because REPEAT mode
        self.assertEqual(al1["triggered"], 1)
        self.assertEqual(al1["trigger_count"], 1)

        # Verify cooldown blocks immediate repeat trigger until cooldown expires
        ok_cooldown = mark_alert_triggered(rsi_alert["id"], db_path=self.tmp_db)
        self.assertFalse(ok_cooldown)

        from backend.database import get_db_connection
        with get_db_connection(self.tmp_db) as conn:
            conn.execute("UPDATE alerts SET triggered_at = '2020-01-01T00:00:00Z' WHERE id = ?", (rsi_alert["id"],))
            conn.commit()

        # Second trigger (after cooldown)
        ok2 = mark_alert_triggered(rsi_alert["id"], db_path=self.tmp_db)
        self.assertTrue(ok2)
        al2 = get_alerts("ETHUSDT", db_path=self.tmp_db)[0]
        self.assertEqual(al2["active"], 1)
        self.assertEqual(al2["trigger_count"], 2)

    # 6. CSV / JSON Dataset Parser
    def test_parse_imported_candles(self):
        csv_sample = (
            "timestamp,open,high,low,close,volume\n"
            "1700000000,50000,50500,49800,50200,150\n"
            "1700003600,50200,50800,50100,50700,210\n"
            "1700007200,50700,51000,50400,50600,180\n"
        )
        parsed = parse_imported_candles(csv_sample)
        self.assertEqual(len(parsed), 3)
        self.assertEqual(parsed[0]["time"], 1700000000)
        self.assertEqual(parsed[0]["close"], 50200.0)
        self.assertEqual(parsed[1]["high"], 50800.0)

        # Save and retrieve custom dataset in SQLite
        save_custom_dataset("MY_BACKTEST_BTC", "1h", parsed, display_name="My Backtest BTC", db_path=self.tmp_db)
        retrieved = get_custom_dataset("MY_BACKTEST_BTC", "1h", db_path=self.tmp_db)
        self.assertEqual(len(retrieved), 3)
        self.assertEqual(retrieved[2]["close"], 50600.0)

    # 7. Synthetic Klines & Orderbook Walls Logic
    def test_synthetic_and_orderbook(self):
        candles = generate_synthetic_klines("BTCUSDT", "1h", 100)
        self.assertEqual(len(candles), 100)
        self.assertTrue(candles[0]["high"] >= candles[0]["low"])

        bids = [[67000.0, 10.0], [66500.0, 25.0]]
        asks = [[67100.0, 8.0], [67500.0, 15.0]]
        ob = _analyze_orderbook("BTCUSDT", bids, asks)
        self.assertEqual(ob["bestBid"], 67000.0)
        self.assertEqual(ob["bestAsk"], 67100.0)
        self.assertEqual(ob["spread"], 100.0)
        self.assertGreater(len(ob["bidWalls"]), 0)

    # 8. Side Normalization (BUY -> LONG, SELL -> SHORT)
    def test_buy_sell_side_normalization(self):
        t_buy = open_paper_trade({
            "symbol": "BTCUSDT",
            "side": "BUY",
            "entryPrice": 65000.0,
            "sizeUsd": 6500.0
        }, db_path=self.tmp_db)
        self.assertEqual(t_buy["side"], "LONG")

        t_sell = open_paper_trade({
            "symbol": "BTCUSDT",
            "side": "sell",
            "entryPrice": 65000.0,
            "sizeUsd": 6500.0
        }, db_path=self.tmp_db)
        self.assertEqual(t_sell["side"], "SHORT")

    # 9. Pending Limit Order Activation and Deletion
    def test_limit_order_pending_and_activate(self):
        from backend.database import activate_pending_trade, delete_paper_trade

        # Create Limit order at 60,000 (status should be PENDING)
        t_limit = open_paper_trade({
            "symbol": "BTCUSDT",
            "side": "LONG",
            "orderType": "LIMIT",
            "entryPrice": 60000.0,
            "sizeUsd": 12000.0,
            "tpPrice": 66000.0,
            "slPrice": 58000.0
        }, db_path=self.tmp_db)
        self.assertEqual(t_limit["status"], "PENDING")
        self.assertEqual(t_limit["order_type"], "LIMIT")

        pending = get_paper_trades("BTCUSDT", status="PENDING", db_path=self.tmp_db)
        self.assertEqual(len(pending), 1)

        # Activate the pending limit trade at 59,950
        activated = activate_pending_trade(t_limit["id"], fill_price=59950.0, db_path=self.tmp_db)
        self.assertTrue(activated)

        open_trades = get_paper_trades("BTCUSDT", status="OPEN", db_path=self.tmp_db)
        self.assertEqual(len(open_trades), 1)
        self.assertEqual(open_trades[0]["entry_price"], 59950.0)
        self.assertEqual(open_trades[0]["status"], "OPEN")

        # Test trade deletion
        del_count = delete_paper_trade(t_limit["id"], db_path=self.tmp_db)
        self.assertEqual(del_count, 1)
        self.assertEqual(len(get_paper_trades("BTCUSDT", status="OPEN", db_path=self.tmp_db)), 0)

    # 10. Yahoo Quotes & Watchlist
    def test_yahoo_quotes_fetching(self):
        from backend.market_data import get_watchlist_tickers
        from api.yahoo import get_single_quote
        from unittest.mock import patch

        fake_yahoo_resp = {
            "chart": {
                "result": [{
                    "meta": {
                        "regularMarketPrice": 585.50,
                        "previousClose": 580.00,
                        "regularMarketDayHigh": 588.00,
                        "regularMarketDayLow": 579.50,
                        "regularMarketVolume": 45000000
                    }
                }]
            }
        }
        with patch("api.yahoo._fetch_yahoo_chart", return_value=fake_yahoo_resp):
            # Test single quote fetcher
            res = get_single_quote("SPY")
            self.assertIsInstance(res, dict)
            self.assertEqual(res["symbol"], "SPY")
            self.assertEqual(res["price"], 585.50)
            self.assertAlmostEqual(res["changePercent"], 0.95, places=2)

            # Test watchlist tickers integration
            tickers = get_watchlist_tickers(db_path=self.tmp_db)
            self.assertGreater(len(tickers), 0)
            spy_item = next((t for t in tickers if t["symbol"] == "SPY"), None)
            if spy_item:
                self.assertIn("price", spy_item)
                self.assertIn("changePct", spy_item)

        # Test api/yahoo quote endpoint batch limit (supports up to 150 items)
        from api.yahoo import app as yahoo_app
        captured_status = []
        def dummy_start_response(status, headers):
            captured_status.append(status)

        # 1. 89 valid symbols should succeed with 200
        syms_89 = ",".join([f"SYM{i}" for i in range(89)])
        with patch("api.yahoo.get_quotes_batch", return_value=[]):
            captured_status.clear()
            yahoo_app({"REQUEST_METHOD": "GET", "QUERY_STRING": f"quote={syms_89}"}, dummy_start_response)
            self.assertTrue(captured_status[0].startswith("200"))

        # 2. > 150 symbols should return 400
        syms_151 = ",".join([f"S{i}" for i in range(151)])
        captured_status.clear()
        yahoo_app({"REQUEST_METHOD": "GET", "QUERY_STRING": f"quote={syms_151}"}, dummy_start_response)
        self.assertTrue(captured_status[0].startswith("400"))

        # 3. GEL Forex symbol parsing, quote extraction, and daily candles via NBG
        from api.yahoo import _parse_gel_symbol, _nbg_quote_entry, _build_nbg_daily_candles
        self.assertEqual(_parse_gel_symbol("USDGEL=X"), ("USD", False))
        self.assertEqual(_parse_gel_symbol("GEL=X"), ("USD", False))
        self.assertEqual(_parse_gel_symbol("GELUSD=X"), ("USD", True))
        self.assertEqual(_parse_gel_symbol("EURGEL=X"), ("EUR", False))
        self.assertIsNone(_parse_gel_symbol("EURUSD=X"))

        sample_nbg_map = {
            "USD": {"quantity": 1, "rate": 2.6000, "diff": 0.0100, "validFrom": "2026-11-21"},
            "RUB": {"quantity": 100, "rate": 3.1500, "diff": -0.0500, "validFrom": "2026-11-21"},
        }
        q_usd = _nbg_quote_entry("USDGEL=X", sample_nbg_map)
        self.assertEqual(q_usd["price"], 2.6)
        self.assertAlmostEqual(q_usd["changePercent"], 0.39, places=2)

        q_inv = _nbg_quote_entry("GELUSD=X", sample_nbg_map)
        self.assertAlmostEqual(q_inv["price"], round(1.0 / 2.6, 4), places=4)
        self.assertLess(q_inv["changePercent"], 0)

        q_rub = _nbg_quote_entry("RUBGEL=X", sample_nbg_map)
        self.assertEqual(q_rub["price"], 3.15)
        self.assertAlmostEqual(q_rub["changePercent"], -1.56, places=2)

        fake_history = [
            ("2026-11-19", {"USD": {"quantity": 1, "rate": 2.58, "diff": 0.0, "validFrom": "2026-11-19"}}),
            ("2026-11-20", {"USD": {"quantity": 1, "rate": 2.59, "diff": 0.01, "validFrom": "2026-11-20"}}),
            ("2026-11-21", {"USD": {"quantity": 1, "rate": 2.60, "diff": 0.01, "validFrom": "2026-11-21"}}),
        ]
        with patch("api.yahoo._fetch_nbg_history_maps", return_value=fake_history):
            daily = _build_nbg_daily_candles("USD", False, "1d")
            self.assertEqual(len(daily), 3)
            self.assertEqual(daily[-1][1], 2.59)
            self.assertEqual(daily[-1][4], 2.60)

    # 11. PWA Assets & Manifest Validation
    def test_pwa_assets_and_manifest(self):
        manifest_path = os.path.join(BASE_DIR, "web", "manifest.json")
        sw_path = os.path.join(BASE_DIR, "web", "sw.js")
        icons_dir = os.path.join(BASE_DIR, "web", "icons")

        self.assertTrue(os.path.isfile(manifest_path), "manifest.json must exist")
        self.assertTrue(os.path.isfile(sw_path), "sw.js must exist")
        self.assertTrue(os.path.isdir(icons_dir), "icons directory must exist")

        with open(manifest_path, "r", encoding="utf-8") as f:
            manifest = json.load(f)

        self.assertEqual(manifest.get("display"), "standalone")
        self.assertEqual(manifest.get("theme_color"), "#0b0e14")
        self.assertGreaterEqual(len(manifest.get("icons", [])), 2)

        # Verify icons exist on disk
        for icon in manifest.get("icons", []):
            icon_file = os.path.join(BASE_DIR, "web", icon["src"].lstrip("/"))
            self.assertTrue(os.path.isfile(icon_file), f"Icon file {icon['src']} must exist")

    # 12. New Timeframes & Candle Aggregation (3d, 5d, 2w, 1M, 3M, 6M, 1Y)
    def test_new_timeframes_and_candle_aggregation(self):
        from backend.market_data import aggregate_candles, generate_synthetic_klines
        from api.yahoo import aggregate_yahoo_candles

        # A. Synthetic step checks
        tf_steps = {
            "3d": 259200,
            "5d": 432000,
            "2w": 1209600,
            "1M": 2592000,
            "3M": 7776000,
            "6M": 15552000,
            "1Y": 31536000
        }
        for tf, expected_step in tf_steps.items():
            candles = generate_synthetic_klines("BTCUSDT", tf, limit=5)
            self.assertEqual(len(candles), 5)
            step = candles[1]["time"] - candles[0]["time"]
            self.assertEqual(step, expected_step, f"Interval {tf} expected step {expected_step}, got {step}")

        # B. 5d aggregation from 1d bars
        mock_daily = [
            {"time": 1700000000 + i * 86400, "open": 100 + i, "high": 110 + i, "low": 90 + i, "close": 105 + i, "volume": 10}
            for i in range(15)
        ]
        agg_5d = aggregate_candles(mock_daily, "5d")
        self.assertEqual(len(agg_5d), 3)
        self.assertEqual(agg_5d[0]["open"], mock_daily[0]["open"])
        self.assertEqual(agg_5d[0]["close"], mock_daily[4]["close"])
        self.assertEqual(agg_5d[0]["high"], max(c["high"] for c in mock_daily[:5]))
        self.assertEqual(agg_5d[0]["low"], min(c["low"] for c in mock_daily[:5]))
        self.assertEqual(agg_5d[0]["volume"], 50)

        # C. 2w aggregation from 1w bars
        mock_weekly = [
            {"time": 1700000000 + i * 604800, "open": 200 + i, "high": 220 + i, "low": 190 + i, "close": 210 + i, "volume": 100}
            for i in range(4)
        ]
        agg_2w = aggregate_candles(mock_weekly, "2w")
        self.assertEqual(len(agg_2w), 2)
        self.assertEqual(agg_2w[0]["open"], mock_weekly[0]["open"])
        self.assertEqual(agg_2w[0]["close"], mock_weekly[1]["close"])

        # D. Yahoo list-format aggregation
        mock_yahoo_daily = [
            [1700000000 + i * 86400, 100 + i, 110 + i, 90 + i, 105 + i, 50.0]
            for i in range(10)
        ]
        agg_yahoo_5d = aggregate_yahoo_candles(mock_yahoo_daily, "5d")
        self.assertEqual(len(agg_yahoo_5d), 2)
        self.assertEqual(agg_yahoo_5d[0][1], mock_yahoo_daily[0][1])
        self.assertEqual(agg_yahoo_5d[0][4], mock_yahoo_daily[4][4])
        self.assertEqual(agg_yahoo_5d[0][5], 250.0)

        # E. Comprehensive tests for 4h, 3d, 3M, 6M, 1Y (verifying no UnboundLocalError or AttributeError)
        base_midnight = 1700006400  # 2023-11-15 00:00:00 UTC
        mock_hourly = [
            {"time": base_midnight + i * 3600, "open": 50 + i, "high": 52 + i, "low": 49 + i, "close": 51 + i, "volume": 5}
            for i in range(8)
        ]
        agg_4h = aggregate_candles(mock_hourly, "4h")
        self.assertEqual(len(agg_4h), 2)

        mock_monthly = [
            {"time": 1704067200 + i * 2678400, "open": 1000 + i, "high": 1100 + i, "low": 950 + i, "close": 1050 + i, "volume": 100}
            for i in range(6)
        ]
        agg_3m = aggregate_candles(mock_monthly, "3M")
        self.assertEqual(len(agg_3m), 2)
        agg_6m = aggregate_candles(mock_monthly, "6M")
        self.assertEqual(len(agg_6m), 1)
        agg_1y = aggregate_candles(mock_monthly, "1y")
        self.assertEqual(len(agg_1y), 1)

        # Yahoo 4h, 3M, 6M, 1Y
        mock_yahoo_hourly = [
            [base_midnight + i * 3600, 50 + i, 52 + i, 49 + i, 51 + i, 5.0]
            for i in range(8)
        ]
        agg_yahoo_4h = aggregate_yahoo_candles(mock_yahoo_hourly, "4h")
        self.assertEqual(len(agg_yahoo_4h), 2)

        mock_yahoo_monthly = [
            [1704067200 + i * 2678400, 1000 + i, 1100 + i, 950 + i, 1050 + i, 100.0]
            for i in range(6)
        ]
        agg_yahoo_3m = aggregate_yahoo_candles(mock_yahoo_monthly, "3M")
        self.assertEqual(len(agg_yahoo_3m), 2)
        agg_yahoo_6m = aggregate_yahoo_candles(mock_yahoo_monthly, "6M")
        self.assertEqual(len(agg_yahoo_6m), 1)
        agg_yahoo_1y = aggregate_yahoo_candles(mock_yahoo_monthly, "1Y")
        self.assertEqual(len(agg_yahoo_1y), 1)

    # 13. Gaussian Channel Indicator Verification
    def test_gaussian_channel_indicator(self):
        import subprocess
        script = """
        const IndicatorsEngine = require('./web/indicators_engine.js');
        if (typeof IndicatorsEngine.gaussianChannel !== 'function') process.exit(1);
        if (typeof IndicatorsEngine.gaussianFilter !== 'function') process.exit(2);
        const candles = [
            { time: 100, open: 10, high: 12, low: 9, close: 11, volume: 100 },
            { time: 200, open: 11, high: 13, low: 10, close: 12, volume: 110 },
            { time: 300, open: 12, high: 14, low: 11, close: 13, volume: 120 }
        ];
        const res = IndicatorsEngine.gaussianChannel(candles, 20, 4, 1.414);
        if (!res.middle || !res.upper || !res.lower || !res.direction) process.exit(3);
        if (res.middle.length !== 3 || res.upper.length !== 3) process.exit(4);
        process.exit(0);
        """
        proc = subprocess.run(["node", "-e", script], cwd=BASE_DIR, capture_output=True, text=True)
        self.assertEqual(proc.returncode, 0, f"Node indicator test failed: {proc.stderr}")

    # 14. Paper Trading Status Guard & Level Updates
    def test_paper_trading_status_guard_and_level_updates(self):
        # Open trade
        trade = open_paper_trade({
            "symbol": "ETHUSDT",
            "side": "LONG",
            "entryPrice": 3000.0,
            "sizeUsd": 6000.0,
            "slPrice": 2900.0,
            "tpPrice": 3300.0
        }, db_path=self.tmp_db)
        t_id = trade["id"]

        # 1. Update entry only - must NOT clear slPrice or tpPrice!
        ok = update_paper_trade_levels(t_id, entry_price=3050.0, db_path=self.tmp_db)
        self.assertTrue(ok)
        t_updated = next(t for t in get_paper_trades(db_path=self.tmp_db) if t["id"] == t_id)
        self.assertEqual(t_updated["entry_price"], 3050.0)
        self.assertEqual(t_updated["sl_price"], 2900.0)
        self.assertEqual(t_updated["tp_price"], 3300.0)

        # 2. First close at 3200 -> PnL: (3200 - 3050) * qty
        qty = t_updated["qty"]
        expected_pnl = round((3200.0 - 3050.0) * qty, 2)
        close_1 = close_paper_trade(t_id, exit_price=3200.0, reason="Target 1", db_path=self.tmp_db)
        self.assertEqual(close_1["status"], "CLOSED")
        self.assertEqual(close_1["realized_pnl"], expected_pnl)

        # 3. Second close on already-closed trade must NOT overwrite PnL!
        close_2 = close_paper_trade(t_id, exit_price=2500.0, reason="Late Re-trigger", db_path=self.tmp_db)
        self.assertEqual(close_2["status"], "CLOSED")
        self.assertEqual(close_2["realized_pnl"], expected_pnl)
        self.assertTrue(close_2.get("already_closed"))

    # 15. Server Security Controls (Host, Origin, Content-Length, Symbol Regex)
    def test_server_security_controls(self):
        from backend.server import is_valid_symbol, StudioRequestHandler

        # Symbol regex validation
        self.assertTrue(is_valid_symbol("BTCUSDT"))
        self.assertTrue(is_valid_symbol("AAPL"))
        self.assertTrue(is_valid_symbol("^GSPC"))
        self.assertTrue(is_valid_symbol("EUR_USD"))
        self.assertFalse(is_valid_symbol("<IMG SRC=X ONERROR=1>"))
        self.assertFalse(is_valid_symbol("../../etc/passwd"))
        self.assertFalse(is_valid_symbol("DROP TABLE;--"))
        self.assertFalse(is_valid_symbol(""))
        self.assertFalse(is_valid_symbol("TOOLONGSYMBOLNAMETHATEXCEEDSTWENTYCHARS"))

        # Test request handler host & origin validation helpers
        class DummyHandler:
            headers = {}
            _is_safe_host = StudioRequestHandler._is_safe_host
            _is_safe_origin = StudioRequestHandler._is_safe_origin

        dh = DummyHandler()
        dh.headers = {"Host": "127.0.0.1:8788"}
        self.assertTrue(dh._is_safe_host())
        self.assertTrue(dh._is_safe_origin())

        # Malicious Host header (DNS rebinding)
        dh.headers = {"Host": "attacker-dns-rebind.com:8788"}
        self.assertFalse(dh._is_safe_host())

        # Cross-Origin request from arbitrary domain
        dh.headers = {"Host": "127.0.0.1:8788", "Origin": "https://evil.example.com"}
        self.assertFalse(dh._is_safe_origin())

        # Safe local origin
        dh.headers = {"Host": "127.0.0.1:8788", "Origin": "http://127.0.0.1:8788"}
        self.assertTrue(dh._is_safe_origin())

    # 16. Paper Trading Validation Controls (Invalid side, negative qty, NaN, SL/TP side)
    def test_paper_trading_validation_controls(self):
        # 1. Invalid side must raise ValueError
        with self.assertRaises(ValueError):
            open_paper_trade({"symbol": "BTCUSDT", "side": "NOT_A_SIDE", "entryPrice": 60000, "qty": 1.0}, db_path=self.tmp_db)

        # 2. Negative quantity must raise ValueError
        with self.assertRaises(ValueError):
            open_paper_trade({"symbol": "BTCUSDT", "side": "LONG", "entryPrice": 60000, "qty": -5.0}, db_path=self.tmp_db)

        # 3. Non-positive entry price must raise ValueError
        with self.assertRaises(ValueError):
            open_paper_trade({"symbol": "BTCUSDT", "side": "LONG", "entryPrice": -100.0, "qty": 1.0}, db_path=self.tmp_db)

        # 4. Invalid SL/TP for LONG (SL must be < entry, TP must be > entry)
        with self.assertRaises(ValueError):
            open_paper_trade({"symbol": "BTCUSDT", "side": "LONG", "entryPrice": 60000, "slPrice": 65000, "qty": 1.0}, db_path=self.tmp_db)
        with self.assertRaises(ValueError):
            open_paper_trade({"symbol": "BTCUSDT", "side": "LONG", "entryPrice": 60000, "tpPrice": 55000, "qty": 1.0}, db_path=self.tmp_db)

        # 5. Invalid SL/TP for SHORT (SL must be > entry, TP must be < entry)
        with self.assertRaises(ValueError):
            open_paper_trade({"symbol": "BTCUSDT", "side": "SHORT", "entryPrice": 60000, "slPrice": 55000, "qty": 1.0}, db_path=self.tmp_db)
        with self.assertRaises(ValueError):
            open_paper_trade({"symbol": "BTCUSDT", "side": "SHORT", "entryPrice": 60000, "tpPrice": 65000, "qty": 1.0}, db_path=self.tmp_db)

        # 6. Valid trade creation succeeds
        trade = open_paper_trade({
            "symbol": "BTCUSDT",
            "side": "LONG",
            "entryPrice": 60000.0,
            "slPrice": 58000.0,
            "tpPrice": 65000.0,
            "qty": 0.5
        }, db_path=self.tmp_db)
        self.assertEqual(trade["side"], "LONG")
        self.assertEqual(trade["qty"], 0.5)

        # 7. Invalid exit price on close must raise ValueError
        with self.assertRaises(ValueError):
            close_paper_trade(trade["id"], exit_price=-500.0, db_path=self.tmp_db)

    # 17. Timeframe Aggregation Tests (2h, 3m, 6h, 12h)
    def test_timeframe_aggregations_comprehensive(self):
        from backend.market_data import aggregate_candles

        # Base 1h candles: 10 hourly candles starting at UTC 00:00
        base_1h = []
        start_ts = 1700006400  # 2023-11-15 00:00:00 UTC
        for i in range(10):
            base_1h.append({
                "time": start_ts + i * 3600,
                "open": 100.0 + i,
                "high": 105.0 + i,
                "low": 95.0 + i,
                "close": 102.0 + i,
                "volume": 10.0
            })

        # Test 2h aggregation: 10 1h candles should produce 5 2h candles
        agg_2h = aggregate_candles(base_1h, "2h")
        self.assertEqual(len(agg_2h), 5)
        self.assertEqual(agg_2h[0]["time"], start_ts)
        self.assertEqual(agg_2h[0]["open"], 100.0)
        self.assertEqual(agg_2h[0]["high"], 106.0) # max(105, 106)
        self.assertEqual(agg_2h[0]["close"], 103.0) # close of 2nd bar
        self.assertEqual(agg_2h[0]["volume"], 20.0)

        # Test 6h aggregation: 10 1h candles (00:00 to 09:00) -> 2 chunks (00-06, 06-10)
        agg_6h = aggregate_candles(base_1h, "6h")
        self.assertEqual(len(agg_6h), 2)
        self.assertEqual(agg_6h[0]["open"], 100.0)
        self.assertEqual(agg_6h[0]["volume"], 60.0)

        # Test 3m aggregation from 1m candles
        base_1m = []
        for i in range(9):
            base_1m.append({
                "time": start_ts + i * 60,
                "open": 50.0 + i,
                "high": 52.0 + i,
                "low": 48.0 + i,
                "close": 51.0 + i,
                "volume": 5.0
            })
        agg_3m = aggregate_candles(base_1m, "3m")
        self.assertEqual(len(agg_3m), 3)
        self.assertEqual(agg_3m[0]["volume"], 15.0)

    # 18. Dataset Parser Sanitize & OHLC Invariant Enforcement
    def test_dataset_parser_sanitization(self):
        from backend.market_data import parse_imported_candles

        # Malformed raw text with bad high/low and duplicate timestamp
        raw_csv = """date,open,high,low,close,volume
2023-01-01,100,90,110,105,10
2023-01-01,100,120,95,115,20
2023-01-02,110,125,105,120,-5
"""
        parsed = parse_imported_candles(raw_csv)
        self.assertEqual(len(parsed), 2) # deduplicated timestamp
        # Invariant: high must be >= max(open, close), low <= min(open, close)
        self.assertGreaterEqual(parsed[0]["high"], max(parsed[0]["open"], parsed[0]["close"]))
        self.assertLessEqual(parsed[0]["low"], min(parsed[0]["open"], parsed[0]["close"]))
        # Non-negative volume
        self.assertGreaterEqual(parsed[1]["volume"], 0.0)

    # 19. Full Studio Backup & Restore
    def test_full_backup_and_restore(self):
        from backend.database import export_full_backup, import_full_backup, save_drawing, add_alert

        save_drawing({
            "id": "drw_test_backup",
            "symbol": "BTCUSDT",
            "toolType": "trendline",
            "points": [{"barIndex": 1, "price": 50000}],
            "style": {"color": "#3b82f6"}
        }, db_path=self.tmp_db)

        add_alert({
            "symbol": "BTCUSDT",
            "condition": "CROSS_ABOVE",
            "targetPrice": 95000.0,
            "message": "ATH Alert"
        }, db_path=self.tmp_db)

        backup = export_full_backup(db_path=self.tmp_db)
        self.assertIn("workspaces", backup)
        self.assertIn("drawings", backup)
        self.assertIn("alerts", backup)
        self.assertEqual(backup["version"], "2.0")
        self.assertTrue(any(d["id"] == "drw_test_backup" for d in backup["drawings"]))

        # Restore into another payload
        restore_res = import_full_backup(backup, db_path=self.tmp_db)
        self.assertTrue(restore_res["success"])
        self.assertGreaterEqual(restore_res["restored"]["drawings"], 1)

    # 18. Crypto Futures Derivatives Metrics
    def test_futures_metrics_api(self):
        from backend.market_data import get_futures_metrics

        # Test all metrics
        metrics = get_futures_metrics("BTCUSDT", metric="all", interval="1h", limit=30)
        self.assertEqual(metrics["symbol"], "BTCUSDT")
        self.assertIn("funding", metrics)
        self.assertIn("openInterest", metrics)
        self.assertIn("longShortRatio", metrics)
        self.assertEqual(len(metrics["funding"]), 30)
        self.assertEqual(len(metrics["openInterest"]), 30)
        self.assertEqual(len(metrics["longShortRatio"]), 30)

        # Verify funding rate item structure
        f0 = metrics["funding"][0]
        self.assertIn("time", f0)
        self.assertIn("rate", f0)
        self.assertIsInstance(f0["rate"], float)

        # Verify Open Interest item structure
        oi0 = metrics["openInterest"][0]
        self.assertIn("time", oi0)
        self.assertIn("oi", oi0)
        self.assertIn("oiValue", oi0)
        self.assertGreater(oi0["oi"], 0)

        # Verify Long/Short ratio item structure
        ls0 = metrics["longShortRatio"][0]
        self.assertIn("time", ls0)
        self.assertIn("ratio", ls0)
        self.assertIn("longPct", ls0)
        self.assertIn("shortPct", ls0)
        self.assertAlmostEqual(ls0["longPct"] + ls0["shortPct"], 1.0, places=2)

    # 19. Paper Trade Journal & Analytical Setup Tag
    def test_paper_trade_journal_and_setup_tag(self):
        from backend.database import open_paper_trade, close_paper_trade, update_paper_trade_journal

        # Open trade
        trade = open_paper_trade({
            "symbol": "BTCUSDT",
            "side": "BUY",
            "entry_price": 60000.0,
            "size_usd": 1000.0
        }, db_path=self.tmp_db)
        self.assertIn("id", trade)

        # Close trade
        closed = close_paper_trade(trade["id"], exit_price=62000.0, reason="Take Profit", db_path=self.tmp_db)
        self.assertEqual(closed["status"], "CLOSED")
        self.assertGreater(closed["realized_pnl"], 0)

        # Update journal notes & setup tag
        journal = update_paper_trade_journal(
            trade["id"],
            setup_tag="Breakout",
            notes="Daily supply zone breakout with high volume confirmation",
            db_path=self.tmp_db
        )
        self.assertEqual(journal["id"], trade["id"])
        self.assertEqual(journal["setup_tag"], "Breakout")
        self.assertEqual(journal["notes"], "Daily supply zone breakout with high volume confirmation")

        # Verify invalid trade id raises ValueError
        with self.assertRaises(ValueError):
            update_paper_trade_journal(999999, setup_tag="Scalp", db_path=self.tmp_db)

    # 20. Watchlist Sort Order Preservation & Backup Restore
    def test_watchlist_sort_order_and_backup_restore(self):
        from backend.database import (
            add_watchlist_symbol,
            get_watchlist,
            export_full_backup,
            import_full_backup,
        )

        # Explicitly place a symbol with high sort_order and re-upsert without sort_order
        add_watchlist_symbol("CUSTOMSORTUSDT", display_name="Custom Sort", sort_order=200, db_path=self.tmp_db)
        add_watchlist_symbol("CUSTOMSORTUSDT", display_name="Custom Sort Updated", db_path=self.tmp_db)
        add_watchlist_symbol("CUSTOMNEXTUSDT", display_name="Custom Next", db_path=self.tmp_db)

        wl = {item["symbol"]: item for item in get_watchlist(db_path=self.tmp_db)}
        self.assertEqual(wl["CUSTOMSORTUSDT"]["sort_order"], 200)
        self.assertEqual(wl["CUSTOMSORTUSDT"]["display_name"], "Custom Sort Updated")
        self.assertEqual(wl["CUSTOMNEXTUSDT"]["sort_order"], 201)

        # Round-trip backup/restore must keep watchlist sort_order intact
        backup = export_full_backup(db_path=self.tmp_db)
        import_full_backup(backup, db_path=self.tmp_db)
        restored = {item["symbol"]: item for item in get_watchlist(db_path=self.tmp_db)}
        self.assertEqual(restored["CUSTOMSORTUSDT"]["sort_order"], 200)
        self.assertEqual(restored["CUSTOMNEXTUSDT"]["sort_order"], 201)

    # 21. API Common Helpers (CORS, SSRF Allowlist, Error Statuses)
    def test_api_common_cors_and_push_ssrf_allowlist(self):
        from api._common import build_cors_headers, is_allowed_push_endpoint

        # Default localhost origins allowed when restricted=True
        hdrs_local = dict(build_cors_headers({"HTTP_ORIGIN": "http://127.0.0.1:8788"}, "POST, OPTIONS", restricted=True))
        self.assertEqual(hdrs_local["Access-Control-Allow-Origin"], "http://127.0.0.1:8788")
        hdrs_evil = dict(build_cors_headers({"HTTP_ORIGIN": "https://evil.example.com"}, "POST, OPTIONS", restricted=True))
        self.assertNotIn("Access-Control-Allow-Origin", hdrs_evil)

        # Push endpoint SSRF allowlist
        self.assertTrue(is_allowed_push_endpoint("https://fcm.googleapis.com/fcm/send/abc"))
        self.assertTrue(is_allowed_push_endpoint("https://updates.push.services.mozilla.com/wpush/v2/xyz"))
        self.assertTrue(is_allowed_push_endpoint("https://wns2-bl2p.notify.windows.com/w/?token=1"))
        self.assertFalse(is_allowed_push_endpoint("http://127.0.0.1:8788/internal"))
        self.assertFalse(is_allowed_push_endpoint("https://169.254.169.254/latest/meta-data"))
        self.assertFalse(is_allowed_push_endpoint("https://evil.example.com/push"))

    # 22. Server Error Handling (HTTP 400 on Invalid Input)
    def test_server_http_validation_errors(self):
        import threading
        import urllib.request
        import urllib.error
        from http.server import ThreadingHTTPServer
        import backend.database as db_mod
        from backend.server import StudioRequestHandler

        orig_db_path = db_mod.DB_PATH
        db_mod.DB_PATH = self.tmp_db
        server = ThreadingHTTPServer(("127.0.0.1", 0), StudioRequestHandler)
        port = server.server_port
        t = threading.Thread(target=server.serve_forever, daemon=True)
        t.start()
        try:
            # Malformed JSON must return HTTP 400 with error key
            req = urllib.request.Request(
                f"http://127.0.0.1:{port}/api/alerts",
                data=b"{not-valid-json",
                headers={"Content-Type": "application/json", "Host": f"127.0.0.1:{port}"},
                method="POST"
            )
            with self.assertRaises(urllib.error.HTTPError) as ctx:
                urllib.request.urlopen(req, timeout=3)
            self.assertEqual(ctx.exception.code, 400)
            body = json.loads(ctx.exception.read().decode("utf-8"))
            self.assertIn("error", body)

            # Invalid alert payload (empty symbol)
            req2 = urllib.request.Request(
                f"http://127.0.0.1:{port}/api/alerts",
                data=json.dumps({"symbol": "", "condition": "CROSS_ABOVE"}).encode("utf-8"),
                headers={"Content-Type": "application/json", "Host": f"127.0.0.1:{port}"},
                method="POST"
            )
            with self.assertRaises(urllib.error.HTTPError) as ctx2:
                urllib.request.urlopen(req2, timeout=3)
            self.assertEqual(ctx2.exception.code, 400)
        finally:
            server.shutdown()
            server.server_close()
            db_mod.DB_PATH = orig_db_path

    # 23. Selective & Full Factory Data Reset (DB + HTTP API)
    def test_selective_and_full_reset_database_and_api(self):
        import threading
        import urllib.request
        import urllib.error
        from http.server import ThreadingHTTPServer
        import backend.database as db_mod
        from backend.database import (
            save_drawing, get_drawings,
            open_paper_trade, get_paper_trades,
            add_alert, get_alerts,
            save_workspace, get_workspaces,
            add_watchlist_symbol, get_watchlist,
            save_custom_script, get_custom_scripts,
            save_custom_dataset, get_custom_dataset,
            reset_studio_data,
        )
        from backend.server import StudioRequestHandler

        # Seed user data across all categories
        save_drawing({"id": "rst_d1", "symbol": "BTCUSDT", "toolType": "horizontal", "points": [{"time": 0, "price": 90000}]}, db_path=self.tmp_db)
        open_paper_trade({"symbol": "BTCUSDT", "side": "LONG", "sizeUsd": 1000, "entryPrice": 85000}, db_path=self.tmp_db)
        add_alert({"symbol": "BTCUSDT", "condition": "CROSS_ABOVE", "targetPrice": 95000}, db_path=self.tmp_db)
        save_workspace({"name": "Custom Reset Test WS", "layout": "2x2", "isActive": True, "panes": []}, db_path=self.tmp_db)
        add_watchlist_symbol("TESTCOINUSDT", "Test Coin", "CRYPTO", "BINANCE", db_path=self.tmp_db)
        save_custom_script({"name": "User Reset Script", "code": "return [];", "overlay": True}, db_path=self.tmp_db)
        save_custom_dataset("MYDATA", "1h", [{"time": 1700000000, "open": 10, "high": 12, "low": 9, "close": 11, "volume": 100}], db_path=self.tmp_db)

        # 1. Selective DB reset (drawings + trades only) must preserve other tables
        res_sel = reset_studio_data(["drawings", "trades"], db_path=self.tmp_db)
        self.assertTrue(res_sel["success"])
        self.assertEqual(len(get_drawings("BTCUSDT", db_path=self.tmp_db)), 0)
        self.assertEqual(len(get_paper_trades(db_path=self.tmp_db)), 0)
        self.assertEqual(len(get_alerts(db_path=self.tmp_db)), 1)
        self.assertTrue(any(w["name"] == "Custom Reset Test WS" for w in get_workspaces(db_path=self.tmp_db)))
        self.assertTrue(any(w["symbol"] == "TESTCOINUSDT" for w in get_watchlist(db_path=self.tmp_db)))
        self.assertTrue(any(s["name"] == "User Reset Script" for s in get_custom_scripts(db_path=self.tmp_db)))
        self.assertIsNotNone(get_custom_dataset("MYDATA", "1h", db_path=self.tmp_db))

        # 2. HTTP POST /api/reset validation + full factory reset
        orig_db_path = db_mod.DB_PATH
        db_mod.DB_PATH = self.tmp_db
        server = ThreadingHTTPServer(("127.0.0.1", 0), StudioRequestHandler)
        port = server.server_port
        t = threading.Thread(target=server.serve_forever, daemon=True)
        t.start()
        try:
            # Missing confirm=true must return 400
            req_bad = urllib.request.Request(
                f"http://127.0.0.1:{port}/api/reset",
                data=json.dumps({"categories": ["all"], "confirm": False}).encode("utf-8"),
                headers={"Content-Type": "application/json", "Host": f"127.0.0.1:{port}"},
                method="POST"
            )
            with self.assertRaises(urllib.error.HTTPError) as ctx:
                urllib.request.urlopen(req_bad, timeout=3)
            self.assertEqual(ctx.exception.code, 400)

            # Full reset with confirm=true
            req_ok = urllib.request.Request(
                f"http://127.0.0.1:{port}/api/reset",
                data=json.dumps({"categories": ["all"], "confirm": True}).encode("utf-8"),
                headers={"Content-Type": "application/json", "Host": f"127.0.0.1:{port}"},
                method="POST"
            )
            with urllib.request.urlopen(req_ok, timeout=3) as resp:
                self.assertEqual(resp.status, 200)
                body = json.loads(resp.read().decode("utf-8"))
                self.assertTrue(body["success"])
                self.assertIn("workspaces", body["reseeded"])
                self.assertIn("watchlist", body["reseeded"])
                self.assertIn("scripts", body["reseeded"])

            # Verify defaults re-seeded & custom rows gone
            self.assertEqual(len(get_alerts(db_path=self.tmp_db)), 0)
            ws_names = [w["name"] for w in get_workspaces(db_path=self.tmp_db)]
            self.assertIn("Default Pro Workspace", ws_names)
            self.assertNotIn("Custom Reset Test WS", ws_names)
            wl_syms = [w["symbol"] for w in get_watchlist(db_path=self.tmp_db)]
            self.assertIn("BTCUSDT", wl_syms)
            self.assertNotIn("TESTCOINUSDT", wl_syms)
            self.assertEqual(get_custom_dataset("MYDATA", "1h", db_path=self.tmp_db), [])
            script_names = [s["name"] for s in get_custom_scripts(db_path=self.tmp_db)]
            self.assertNotIn("User Reset Script", script_names)
            self.assertGreater(len(script_names), 0)
        finally:
            server.shutdown()
            server.server_close()
            db_mod.DB_PATH = orig_db_path

    # 24. Multiple Workspaces Keep Independent Indicator Configurations
    def test_multiple_workspaces_independent_indicators(self):
        from backend.database import save_workspace, get_workspaces, activate_workspace

        ws1 = save_workspace({
            "name": "Session 1",
            "layout": "1x1",
            "isActive": True,
            "panes": [{"paneIndex": 0, "symbol": "BTCUSDT", "interval": "1W", "indicators": [{"id": "rsi_1", "type": "RSI", "overlay": False, "enabled": True}]}]
        }, db_path=self.tmp_db)
        ws2 = save_workspace({
            "name": "Session 2",
            "layout": "1x1",
            "isActive": True,
            "panes": [{"paneIndex": 0, "symbol": "BTCUSDT", "interval": "1W", "indicators": [{"id": "macd_2", "type": "MACD", "overlay": False, "enabled": True}]}]
        }, db_path=self.tmp_db)

        self.assertNotEqual(ws1["id"], ws2["id"])
        activate_workspace(ws1["id"], db_path=self.tmp_db)
        all_ws = {w["id"]: w for w in get_workspaces(db_path=self.tmp_db)}
        self.assertTrue(all_ws[ws1["id"]]["isActive"])
        self.assertFalse(all_ws[ws2["id"]]["isActive"])
        self.assertEqual(all_ws[ws1["id"]]["panes"][0]["indicators"][0]["type"], "RSI")
        self.assertEqual(all_ws[ws2["id"]]["panes"][0]["indicators"][0]["type"], "MACD")

    # 25. End-of-History Pagination Returns Empty Candles Instead of Synthetic Fallback
    def test_klines_end_of_history_returns_empty_not_synthetic(self):
        from unittest.mock import patch
        import backend.market_data as md

        with md._CACHE_LOCK:
            md._CACHE.clear()

        with patch("backend.market_data.fetch_binance_klines", return_value=[]), \
             patch("backend.market_data.fetch_bybit_klines", return_value=[]), \
             patch("backend.market_data.fetch_yahoo_klines", return_value=[]):
            res = md.get_klines("BTCUSDT", "1M", limit=400, end_time=1200000000, db_path=self.tmp_db)
            self.assertEqual(res["candles"], [])
            self.assertTrue(res.get("endOfHistory"))
            self.assertNotEqual(res["source"], "SYNTHETIC_FALLBACK")

    # 26. Prediction Markets (Polymarket & Kalshi) Normalization, Scaling, Orderbook & WSGI
    def test_prediction_markets_parsing_scaling_and_orderbook(self):
        import io
        from unittest.mock import patch
        from backend.server import is_valid_symbol
        import backend.market_data as md
        import api.predictions as pred

        # 1. Symbol parsing & server regex validation
        self.assertTrue(pred.is_prediction_symbol("POLY:3215008"))
        self.assertTrue(pred.is_prediction_symbol("PM:3215008"))
        self.assertTrue(pred.is_prediction_symbol("KALSHI:KXELONMARS-99"))
        self.assertEqual(pred.normalize_prediction_symbol("pm:3215008"), "POLY:3215008")
        self.assertEqual(pred.normalize_prediction_symbol("kl:kxelonmars-99"), "KALSHI:KXELONMARS-99")
        self.assertTrue(is_valid_symbol("POLY:3215008"))
        self.assertTrue(is_valid_symbol("KALSHI:KXELONMARS-99"))
        self.assertFalse(is_valid_symbol("POLY:../../etc/passwd"))
        self.assertFalse(is_valid_symbol("UNKNOWN:12345"))

        # 2. Category classification avoids substring false positives
        self.assertEqual(pred._classify_category("Will Borussia Dortmund win UEFA Champions League?"), "SPORTS")
        self.assertEqual(pred._classify_category("Will the Fed cut interest rates by 25 bps?"), "MACRO")
        self.assertEqual(pred._classify_category("Will Bitcoin reach $120,000 in 2026?"), "CRYPTO")

        # 3. Polymarket & Kalshi normalization on 0-100 scale
        pm_norm = pred._normalize_polymarket_market({
            "id": "3215008",
            "question": "Will the Fed increase interest rates by 25 bps?",
            "outcomes": '["Yes", "No"]',
            "outcomePrices": '["0.885", "0.115"]',
            "clobTokenIds": '["111", "222"]',
            "bestBid": 0.88,
            "bestAsk": 0.89,
            "oneDayPriceChange": -0.04,
            "volume24hr": 725922.5,
            "liquidity": 95000.0,
        })
        self.assertEqual(pm_norm["symbol"], "POLY:3215008")
        self.assertAlmostEqual(pm_norm["yesPct"], 88.5)
        self.assertAlmostEqual(pm_norm["noPct"], 11.5)
        self.assertAlmostEqual(pm_norm["change24hPct"], -4.0)
        self.assertEqual(pm_norm["category"], "MACRO")

        kl_norm = pred._normalize_kalshi_market({
            "ticker": "KXELONMARS-99",
            "title": "Will Elon Musk visit Mars before 2099?",
            "yes_bid_dollars": "0.1000",
            "yes_ask_dollars": "0.1300",
            "last_price_dollars": "0.1100",
            "previous_price_dollars": "0.1000",
            "volume_24h_fp": "192.95",
            "open_interest_fp": "40099.40",
        }, event_obj={"series_ticker": "KXELONMARS", "category": "Science and Technology"})
        self.assertEqual(kl_norm["symbol"], "KALSHI:KXELONMARS-99")
        self.assertAlmostEqual(kl_norm["yesPct"], 11.0)
        self.assertAlmostEqual(kl_norm["change24hPct"], 1.0)
        self.assertEqual(kl_norm["category"], "TECH")

        # 4. OHLCV bucketing & continuity on 0-100 scale
        pts = [(3600, 50.0), (3660, 54.0), (3720, 52.0), (7200, 58.0)]
        bars = pred._bucket_points_to_candles(pts, 3600)
        self.assertEqual(len(bars), 2)
        self.assertEqual(bars[0]["open"], 50.0)
        self.assertEqual(bars[0]["high"], 54.0)
        self.assertEqual(bars[0]["close"], 52.0)
        self.assertEqual(bars[1]["open"], 52.0)  # continuity with previous close
        self.assertEqual(bars[1]["close"], 58.0)

        # 5. Kalshi orderbook NO -> YES ask inversion & depth analysis
        with patch("api.predictions._http_get_json", return_value={
            "orderbook_fp": {
                "yes_dollars": [["0.4000", "100.00"], ["0.4200", "250.00"]],
                "no_dollars": [["0.5500", "200.00"], ["0.5000", "50.00"]],
            }
        }):
            raw_ob = pred.fetch_prediction_orderbook("KALSHI:KXELONMARS-99", limit=50)
            self.assertEqual(raw_ob["bids"][0][0], 42.0)
            self.assertEqual(raw_ob["asks"][0][0], 45.0)  # 1 - 0.55 = 0.45 -> 45.0%
            analyzed = pred.analyze_prediction_orderbook(raw_ob["symbol"], raw_ob["bids"], raw_ob["asks"], source="KALSHI")
            self.assertEqual(analyzed["bestBid"], 42.0)
            self.assertEqual(analyzed["bestAsk"], 45.0)
            self.assertAlmostEqual(analyzed["spread"], 3.0)

        # 6. market_data routing + WSGI handler
        with pred._CACHE_LOCK:
            pred._CACHE.clear()
        with patch("api.predictions._http_get_json", return_value={"history": [{"t": 1700000000, "p": 0.61}, {"t": 1700000600, "p": 0.64}]}):
            kres = md.get_klines("POLY:3215008", "1h", limit=50, db_path=self.tmp_db)
            self.assertEqual(kres["source"], "POLYMARKET")
            self.assertGreaterEqual(len(kres["candles"]), 1)
            self.assertGreaterEqual(kres["candles"][-1]["close"], 60.0)

        captured = {}
        def _start_resp(status, headers):
            captured["status"] = status
            captured["headers"] = headers

        body = pred.app({
            "REQUEST_METHOD": "GET",
            "QUERY_STRING": "action=quote&symbol=POLY:3215008",
            "wsgi.input": io.BytesIO(b""),
        }, _start_resp)
        self.assertTrue(captured["status"].startswith("200"))
        q_payload = json.loads(b"".join(body).decode("utf-8"))
        self.assertEqual(q_payload["symbol"], "POLY:3215008")
        self.assertAlmostEqual(q_payload["price"], 88.5)


if __name__ == "__main__":
    unittest.main()
