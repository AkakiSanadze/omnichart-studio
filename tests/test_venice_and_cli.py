"""
Tests for Venice.ai Integration, Hermes CLI & Live Agent Bridge
"""

import json
import os
import subprocess
import sys
import unittest

import tempfile

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from backend.database import (
    init_db, get_workspaces, get_drawings, get_paper_trades, get_alerts
)
import backend.server as server_mod


class TestVeniceAndHermesCLI(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp_fd, cls.tmp_db = tempfile.mkstemp(suffix=".db")
        os.close(cls.tmp_fd)
        cls._orig_env = os.environ.get("OMNICHART_DB_PATH")
        os.environ["OMNICHART_DB_PATH"] = cls.tmp_db
        init_db(cls.tmp_db)

    @classmethod
    def tearDownClass(cls):
        if cls._orig_env is not None:
            os.environ["OMNICHART_DB_PATH"] = cls._orig_env
        else:
            os.environ.pop("OMNICHART_DB_PATH", None)
        if os.path.exists(cls.tmp_db):
            try:
                os.remove(cls.tmp_db)
            except OSError:
                pass

    def test_01_cli_state_json(self):
        cmd = [sys.executable, os.path.join(BASE_DIR, "backend", "cli.py"), "state", "--json"]
        res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        self.assertEqual(res.returncode, 0, f"CLI state failed: {res.stderr}")
        data = json.loads(res.stdout)
        self.assertTrue(data.get("ok"))
        self.assertIn("activeWorkspace", data)
        self.assertIn("openTrades", data)

    def test_02_cli_market_analyze_json(self):
        cmd = [sys.executable, os.path.join(BASE_DIR, "backend", "cli.py"), "market", "analyze", "BTCUSDT", "--tf", "1h", "--json"]
        res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        self.assertEqual(res.returncode, 0, f"CLI market analyze failed: {res.stderr}")
        data = json.loads(res.stdout)
        self.assertEqual(data["symbol"], "BTCUSDT")
        self.assertIn("price", data)
        self.assertIn("rating", data)
        self.assertIn("rsi14", data)
        self.assertIn("ema20", data)
        self.assertIn("superTrend", data)
        self.assertIn("bloodbathTattooSentiment", data)
        self.assertGreaterEqual(data["bloodbathTattooSentiment"], 0.0)
        self.assertLessEqual(data["bloodbathTattooSentiment"], 100.0)

    def test_03_cli_chart_switch_and_draw(self):
        # Switch chart
        cmd_sw = [sys.executable, os.path.join(BASE_DIR, "backend", "cli.py"), "chart", "switch", "SOLUSDT", "--tf", "15m", "--pane", "0"]
        res_sw = subprocess.run(cmd_sw, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        self.assertEqual(res_sw.returncode, 0)
        self.assertIn("SOLUSDT", res_sw.stdout)

        # Check DB workspace updated
        ws = get_workspaces()
        active = next(w for w in ws if w.get("isActive"))
        pane0 = next(p for p in active["panes"] if p.get("paneIndex") == 0)
        self.assertEqual(pane0["symbol"], "SOLUSDT")
        self.assertEqual(pane0["interval"], "15m")

        # Draw level
        cmd_drw = [
            sys.executable, os.path.join(BASE_DIR, "backend", "cli.py"),
            "chart", "draw", "horizontal", "--symbol", "SOLUSDT", "--price", "175.5",
            "--label", "Test Support", "--color", "#10b981"
        ]
        res_drw = subprocess.run(cmd_drw, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        self.assertEqual(res_drw.returncode, 0)

        # Verify drawing exists in DB
        drawings = get_drawings(symbol="SOLUSDT")
        found = any(d.get("label") == "Test Support" and any(p.get("price") == 175.5 for p in d.get("points", [])) for d in drawings)
        self.assertTrue(found, "Drawing not found in SQLite database")

        # Restore workspace to default BTCUSDT / 1W so other test suites are isolated
        cmd_reset = [sys.executable, os.path.join(BASE_DIR, "backend", "cli.py"), "chart", "switch", "BTCUSDT", "--tf", "1W", "--pane", "0"]
        subprocess.run(cmd_reset, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)

    def test_04_cli_paper_trade_workflow(self):
        # Open trade
        cmd_open = [
            sys.executable, os.path.join(BASE_DIR, "backend", "cli.py"),
            "trade", "open", "--symbol", "ETHUSDT", "--side", "BUY", "--size", "1500",
            "--entry", "2800", "--sl", "2700", "--tp", "3000"
        ]
        res_open = subprocess.run(cmd_open, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        self.assertEqual(res_open.returncode, 0)
        self.assertIn("Opened paper trade #", res_open.stdout)

        trades = get_paper_trades(symbol="ETHUSDT", status="OPEN")
        self.assertTrue(len(trades) > 0)
        trade_id = trades[-1]["id"]

        # Close trade
        cmd_close = [
            sys.executable, os.path.join(BASE_DIR, "backend", "cli.py"),
            "trade", "close", "--id", str(trade_id), "--exit-price", "2950", "--reason", "CLI Profit"
        ]
        res_close = subprocess.run(cmd_close, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        self.assertEqual(res_close.returncode, 0)
        self.assertIn("Closed trade #", res_close.stdout)

    def test_05_agent_command_bridge_queues(self):
        # Test server-level command queue and state
        with server_mod._AGENT_LOCK:
            server_mod._AGENT_CMD_QUEUE.clear()
            server_mod._AGENT_CMD_QUEUE.append({"action": "SWITCH_SYMBOL", "params": {"symbol": "BTCUSDT"}})
            polled = list(server_mod._AGENT_CMD_QUEUE)
            server_mod._AGENT_CMD_QUEUE.clear()

        self.assertEqual(len(polled), 1)
        self.assertEqual(polled[0]["action"], "SWITCH_SYMBOL")

    def test_06_cloud_sync_api_key_isolation(self):
        # Read app.js and confirm getPayload & pullSync filter out venice & api_key
        app_js_path = os.path.join(BASE_DIR, "web", "app.js")
        with open(app_js_path, "r", encoding="utf-8") as f:
            content = f.read()

        self.assertIn("key.includes('venice')", content)
        self.assertIn("key.includes('api_key')", content)

    def test_07_venice_token_and_diem_support(self):
        from backend.market_data import get_klines, get_watchlist_tickers, is_crypto_symbol
        from backend.database import get_watchlist

        # 1. Watchlist inclusion
        wl = get_watchlist()
        symbols = [item["symbol"] for item in wl]
        self.assertIn("VVVUSDT", symbols)
        self.assertIn("DIEMUSDT", symbols)

        # 2. Crypto detection
        self.assertTrue(is_crypto_symbol("VVV"))
        self.assertTrue(is_crypto_symbol("VVVUSDT"))
        self.assertTrue(is_crypto_symbol("DIEM"))
        self.assertTrue(is_crypto_symbol("DIEMUSDT"))

        # 3. Klines fetching
        k_vvv = get_klines("VVVUSDT", "1h", 10)
        self.assertIn(k_vvv["source"], ("BYBIT", "GECKOTERMINAL", "COINGECKO", "SYNTHETIC_FALLBACK"))
        self.assertGreater(len(k_vvv.get("candles", [])), 0)

        k_diem = get_klines("DIEMUSDT", "1h", 10)
        self.assertIn(k_diem["source"], ("GECKOTERMINAL", "COINGECKO", "SYNTHETIC_FALLBACK"))
        self.assertGreater(len(k_diem.get("candles", [])), 0)

        # 4. CLI market analyze for VVV and DIEM
        cmd_vvv = [sys.executable, os.path.join(BASE_DIR, "backend", "cli.py"), "market", "analyze", "VVVUSDT", "--tf", "1h", "--json"]
        res_vvv = subprocess.run(cmd_vvv, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        self.assertEqual(res_vvv.returncode, 0)
        data_vvv = json.loads(res_vvv.stdout)
        self.assertEqual(data_vvv["symbol"], "VVVUSDT")
        self.assertIn("price", data_vvv)

        cmd_diem = [sys.executable, os.path.join(BASE_DIR, "backend", "cli.py"), "market", "analyze", "DIEMUSDT", "--tf", "1h", "--json"]
        res_diem = subprocess.run(cmd_diem, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        self.assertEqual(res_diem.returncode, 0)
        data_diem = json.loads(res_diem.stdout)
        self.assertEqual(data_diem["symbol"], "DIEMUSDT")
        self.assertIn("price", data_diem)


if __name__ == "__main__":
    unittest.main()
