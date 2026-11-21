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
        import re
        # Read app.js and confirm getPayload & pullSync filter out venice, api_key & secret tokens
        app_js_path = os.path.join(BASE_DIR, "web", "app.js")
        with open(app_js_path, "r", encoding="utf-8") as f:
            content = f.read()

        self.assertIn("SECRET_KEY_RE", content)
        self.assertGreaterEqual(content.count("SECRET_KEY_RE.test(key)"), 2)
        m = re.search(r"const\s+SECRET_KEY_RE\s*=\s*/([^/]+)/i;", content)
        self.assertIsNotNone(m, "SECRET_KEY_RE regex literal missing in app.js")
        pattern = re.compile(m.group(1), re.IGNORECASE)
        for sensitive_key in (
            "__venice_local_api_key",
            "__venice_session_api_key",
            "user_api_key",
            "ocs.sync_token",
            "auth_secret",
        ):
            self.assertRegex(sensitive_key, pattern)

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

    def test_08_cli_chart_indicator_on_dict_list(self):
        # Default panes store indicators as a list of dicts; CLI chart indicator must toggle without TypeError
        cmd = [
            sys.executable,
            os.path.join(BASE_DIR, "backend", "cli.py"),
            "chart", "indicator", "RSI", "--on"
        ]
        res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, env={**os.environ, "OMNICHART_DB_PATH": self.tmp_db})
        self.assertEqual(res.returncode, 0, msg=res.stderr)
        self.assertIn("RSI", res.stdout)
        ws = get_workspaces(self.tmp_db)[0]
        panes = ws.get("panes", [])
        rsi_items = [ind for ind in panes[0]["indicators"] if isinstance(ind, dict) and ind.get("type") == "RSI"]
        self.assertTrue(any(ind.get("enabled") for ind in rsi_items))

        # Toggle OFF as well
        cmd_off = [
            sys.executable,
            os.path.join(BASE_DIR, "backend", "cli.py"),
            "chart", "indicator", "RSI", "--off"
        ]
        res_off = subprocess.run(cmd_off, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, env={**os.environ, "OMNICHART_DB_PATH": self.tmp_db})
        self.assertEqual(res_off.returncode, 0, msg=res_off.stderr)
        ws2 = get_workspaces(self.tmp_db)[0]
        panes2 = ws2.get("panes", [])
        rsi_items2 = [ind for ind in panes2[0]["indicators"] if isinstance(ind, dict) and ind.get("type") == "RSI"]
        self.assertTrue(rsi_items2 and not any(ind.get("enabled") for ind in rsi_items2))

    def test_09_paper_trade_buy_sell_side_and_import(self):
        from backend.database import (
            get_db_connection, open_paper_trade, update_paper_trade_levels, import_full_backup
        )
        # Insert a trade row with legacy BUY side directly and verify SL/TP validation treats BUY like LONG
        trade = open_paper_trade({"symbol": "BTCUSDT", "side": "BUY", "sizeUsd": 500, "entryPrice": 50000}, db_path=self.tmp_db)
        tid = trade["id"]
        with get_db_connection(self.tmp_db) as conn:
            conn.execute("UPDATE paper_trades SET side = 'BUY' WHERE id = ?", (tid,))
            conn.commit()
        with self.assertRaises(ValueError):
            update_paper_trade_levels(tid, sl_price=51000, db_path=self.tmp_db)
        ok = update_paper_trade_levels(tid, sl_price=48000, tp_price=55000, db_path=self.tmp_db)
        self.assertTrue(ok)
        updated = next(t for t in get_paper_trades(db_path=self.tmp_db) if t["id"] == tid)
        self.assertEqual(updated["sl_price"], 48000.0)
        self.assertEqual(updated["tp_price"], 55000.0)

        # import_full_backup must normalize BUY -> LONG and SELL -> SHORT
        import_full_backup({
            "trades": [
                {"id": 9001, "symbol": "ETHUSDT", "side": "BUY", "entryPrice": 3000, "qty": 1, "sizeUsd": 3000},
                {"id": 9002, "symbol": "SOLUSDT", "side": "SELL", "entryPrice": 150, "qty": 10, "sizeUsd": 1500},
            ]
        }, db_path=self.tmp_db)
        all_trades = {t["id"]: t for t in get_paper_trades(db_path=self.tmp_db)}
        self.assertEqual(all_trades[9001]["side"], "LONG")
        self.assertEqual(all_trades[9002]["side"], "SHORT")

    def test_10_cli_chart_draw_and_clear_drawings(self):
        from backend.database import get_drawings
        env = {**os.environ, "OMNICHART_DB_PATH": self.tmp_db}
        cmd_draw = [
            sys.executable,
            os.path.join(BASE_DIR, "backend", "cli.py"),
            "chart", "draw", "horizontal", "--symbol", "BTCUSDT", "--price", "91000", "--label", "CLI Test", "--color", "#10b981"
        ]
        res_draw = subprocess.run(cmd_draw, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, env=env)
        self.assertEqual(res_draw.returncode, 0, msg=res_draw.stderr)
        self.assertGreaterEqual(len(get_drawings("BTCUSDT", db_path=self.tmp_db)), 1)

        cmd_clr = [
            sys.executable,
            os.path.join(BASE_DIR, "backend", "cli.py"),
            "chart", "clear-drawings", "--symbol", "BTCUSDT"
        ]
        res_clr = subprocess.run(cmd_clr, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, env=env)
        self.assertEqual(res_clr.returncode, 0, msg=res_clr.stderr)
        self.assertEqual(len(get_drawings("BTCUSDT", db_path=self.tmp_db)), 0)

    def test_11_cli_reset_requires_yes_and_resets_selectively(self):
        from backend.database import save_drawing, get_drawings, add_alert, get_alerts
        env = {**os.environ, "OMNICHART_DB_PATH": self.tmp_db, "OMNICHART_SERVER_URL": "http://127.0.0.1:1"}
        save_drawing({"id": "cli_rst_1", "symbol": "ETHUSDT", "toolType": "horizontal", "points": [{"time": 0, "price": 3000}]}, db_path=self.tmp_db)
        add_alert({"symbol": "ETHUSDT", "condition": "CROSS_ABOVE", "targetPrice": 3500}, db_path=self.tmp_db)

        # Without --yes, CLI must refuse and keep data intact
        cmd_no_yes = [sys.executable, os.path.join(BASE_DIR, "backend", "cli.py"), "reset", "--categories", "drawings"]
        res_no = subprocess.run(cmd_no_yes, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, env=env)
        self.assertNotEqual(res_no.returncode, 0)
        self.assertEqual(len(get_drawings("ETHUSDT", db_path=self.tmp_db)), 1)

        # With --yes, CLI resets only drawings and preserves alerts
        cmd_yes = [sys.executable, os.path.join(BASE_DIR, "backend", "cli.py"), "reset", "--categories", "drawings", "--yes", "--json"]
        res_ok = subprocess.run(cmd_yes, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, env=env)
        self.assertEqual(res_ok.returncode, 0, msg=res_ok.stderr)
        payload = json.loads(res_ok.stdout)
        self.assertTrue(payload["success"])
        self.assertEqual(len(get_drawings("ETHUSDT", db_path=self.tmp_db)), 0)
        self.assertEqual(len(get_alerts(db_path=self.tmp_db)), 1)

    def test_12_cli_predictions_open_and_server_endpoint(self):
        import threading
        import urllib.request
        from unittest.mock import patch
        import backend.database as db_mod
        import backend.server as srv_mod
        from backend.database import get_workspaces

        # 1. CLI predictions open updates workspace and targets prediction symbol
        env = {**os.environ, "OMNICHART_DB_PATH": self.tmp_db, "OMNICHART_SERVER_URL": "http://127.0.0.1:1"}
        cmd_open = [
            sys.executable,
            os.path.join(BASE_DIR, "backend", "cli.py"),
            "predictions", "open", "POLY:3215008", "--tf", "1h"
        ]
        res_open = subprocess.run(cmd_open, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, env=env)
        self.assertEqual(res_open.returncode, 0, msg=res_open.stderr)
        ws = get_workspaces(db_path=self.tmp_db)[0]
        self.assertEqual(ws["panes"][0]["symbol"], "POLY:3215008")

        # 2. HTTP /api/predictions endpoint on local server
        orig_db = db_mod.DB_PATH
        db_mod.DB_PATH = self.tmp_db
        srv = srv_mod.ThreadedHTTPServer(("127.0.0.1", 0), srv_mod.StudioRequestHandler)
        port = srv.server_address[1]
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        try:
            mock_list = {
                "ok": True,
                "count": 1,
                "totalMatched": 1,
                "markets": [{
                    "symbol": "POLY:3215008",
                    "provider": "POLYMARKET",
                    "category": "MACRO",
                    "question": "Will the Fed increase interest rates by 25 bps?",
                    "yesPct": 88.5,
                    "noPct": 11.5,
                    "change24hPct": -4.0,
                    "volume24h": 725922.0,
                    "liquidity": 95000.0,
                }],
            }
            with patch("backend.server.list_prediction_markets", return_value=mock_list):
                req = urllib.request.Request(
                    f"http://127.0.0.1:{port}/api/predictions?action=list&limit=5",
                    headers={"Host": f"127.0.0.1:{port}"},
                )
                with urllib.request.urlopen(req, timeout=3) as resp:
                    self.assertEqual(resp.status, 200)
                    body = json.loads(resp.read().decode("utf-8"))
                    self.assertTrue(body["ok"])
                    self.assertEqual(body["markets"][0]["symbol"], "POLY:3215008")
        finally:
            srv.shutdown()
            srv.server_close()
            db_mod.DB_PATH = orig_db


if __name__ == "__main__":
    unittest.main()
