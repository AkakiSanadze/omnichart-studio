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
    init_db, get_workspaces, save_workspace,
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
        init_db(self.tmp_db)

    def tearDown(self):
        os.close(self.tmp_fd)
        if os.path.exists(self.tmp_db):
            os.remove(self.tmp_db)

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
        from backend.market_data import get_watchlist_tickers, _fetch_yahoo_single_quote
        # Test single quote fetcher
        res = _fetch_yahoo_single_quote("SPY")
        self.assertIsInstance(res, dict)
        self.assertEqual(res["symbol"], "SPY")
        self.assertIn("price", res)

        # Test watchlist tickers integration
        tickers = get_watchlist_tickers(db_path=self.tmp_db)
        self.assertGreater(len(tickers), 0)
        spy_item = next((t for t in tickers if t["symbol"] == "SPY"), None)
        if spy_item:
            self.assertIn("price", spy_item)
            self.assertIn("changePct", spy_item)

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
        self.assertGreaterEqual(len(agg_3m), 2)
        agg_6m = aggregate_candles(mock_monthly, "6M")
        self.assertGreaterEqual(len(agg_6m), 1)
        agg_1y = aggregate_candles(mock_monthly, "1y")
        self.assertGreaterEqual(len(agg_1y), 1)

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
        self.assertGreaterEqual(len(agg_yahoo_3m), 2)
        agg_yahoo_6m = aggregate_yahoo_candles(mock_yahoo_monthly, "6M")
        self.assertGreaterEqual(len(agg_yahoo_6m), 1)
        agg_yahoo_1y = aggregate_yahoo_candles(mock_yahoo_monthly, "1Y")
        self.assertGreaterEqual(len(agg_yahoo_1y), 1)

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


if __name__ == "__main__":
    unittest.main()
