"""
OmniChart Studio - Multi-Threaded Local HTTP & REST API Server
Runs on http://127.0.0.1:8788
100% Private, Local, Zero External Dependencies (Python 3.12 Standard Library).
"""

import json
import logging
import mimetypes
import os
import sys
from http import HTTPStatus
from http.server import HTTPServer, SimpleHTTPRequestHandler
from socketserver import ThreadingMixIn
from urllib.parse import parse_qs, urlparse

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from backend.database import (
    init_db, get_workspaces, save_workspace, activate_workspace,
    get_drawings, save_drawing, delete_drawing,
    get_custom_scripts, save_custom_script, delete_custom_script,
    get_paper_trades, open_paper_trade, activate_pending_trade, delete_paper_trade,
    update_paper_trade_levels, close_paper_trade,
    get_alerts, add_alert, mark_alert_triggered, delete_alert,
    get_watchlist, add_watchlist_symbol, remove_watchlist_symbol,
    save_custom_dataset, get_custom_dataset
)
from backend.market_data import (
    get_klines, get_orderbook_walls, get_watchlist_tickers, parse_imported_candles
)

logger = logging.getLogger("OmniChartServer")
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")

PORT = 8788
WEB_DIR = os.path.join(BASE_DIR, "web")


class ThreadedHTTPServer(ThreadingMixIn, HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


class StudioRequestHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=WEB_DIR, **kwargs)

    def log_message(self, format, *args):
        logger.info("%s - [%s] %s" % (self.client_address[0], self.log_date_time_string(), format % args))

    def _send_json(self, data, status=HTTPStatus.OK):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        self.end_headers()
        self.wfile.write(body)

    def _read_json_body(self) -> dict:
        content_len = int(self.headers.get("Content-Length", 0))
        if content_len == 0:
            return {}
        raw = self.rfile.read(content_len).decode("utf-8")
        if not raw.strip():
            return {}
        return json.loads(raw)

    def end_headers(self):
        # Set proper PWA MIME types and Service Worker scope header
        if hasattr(self, "path"):
            p = urlparse(self.path).path
            if p == "/sw.js" or p.endswith("/sw.js"):
                self.send_header("Service-Worker-Allowed", "/")
                self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
                self.send_header("Content-Type", "application/javascript; charset=utf-8")
            elif p == "/manifest.json" or p.endswith("/manifest.json"):
                self.send_header("Content-Type", "application/manifest+json; charset=utf-8")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(HTTPStatus.NO_CONTENT)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path
        qs = parse_qs(parsed.query)

        try:
            # API Routes
            if path == "/api/status":
                return self._send_json({"status": "running", "name": "OmniChart Studio", "port": PORT})

            elif path == "/api/klines":
                symbol = qs.get("symbol", ["BTCUSDT"])[0]
                interval = qs.get("interval", ["1h"])[0]
                limit = int(qs.get("limit", ["500"])[0])
                end_time = qs.get("endTime", [None])[0]
                res = get_klines(symbol=symbol, interval=interval, limit=limit, end_time=end_time)
                return self._send_json(res)

            elif path == "/api/orderbook":
                symbol = qs.get("symbol", ["BTCUSDT"])[0]
                limit = int(qs.get("limit", ["100"])[0])
                res = get_orderbook_walls(symbol=symbol, limit=limit)
                return self._send_json(res)

            elif path == "/api/tickers":
                res = get_watchlist_tickers()
                return self._send_json(res)

            elif path == "/api/watchlist":
                res = get_watchlist()
                return self._send_json(res)

            elif path == "/api/workspaces":
                res = get_workspaces()
                return self._send_json(res)

            elif path == "/api/drawings":
                symbol = qs.get("symbol", [None])[0]
                res = get_drawings(symbol=symbol)
                return self._send_json(res)

            elif path == "/api/scripts":
                res = get_custom_scripts()
                return self._send_json(res)

            elif path == "/api/trades":
                symbol = qs.get("symbol", [None])[0]
                status = qs.get("status", [None])[0]
                res = get_paper_trades(symbol=symbol, status=status)
                return self._send_json(res)

            elif path == "/api/alerts":
                symbol = qs.get("symbol", [None])[0]
                res = get_alerts(symbol=symbol)
                return self._send_json(res)

            # Static Files (index.html, styles.css, js files)
            return super().do_GET()

        except Exception as e:
            logger.error(f"Error handling GET {path}: {e}", exc_info=True)
            return self._send_json({"error": str(e)}, status=HTTPStatus.INTERNAL_SERVER_ERROR)

    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path

        try:
            body = self._read_json_body()

            if path == "/api/workspaces":
                saved = save_workspace(body)
                return self._send_json(saved)

            elif path == "/api/workspaces/activate":
                ws_id = int(body.get("id"))
                ok = activate_workspace(ws_id)
                return self._send_json({"success": ok, "id": ws_id})

            elif path == "/api/drawings":
                saved = save_drawing(body)
                return self._send_json(saved)

            elif path == "/api/scripts":
                saved = save_custom_script(body)
                return self._send_json(saved)

            elif path in ("/api/trades", "/api/trades/open"):
                trade = open_paper_trade(body)
                return self._send_json(trade)

            elif path == "/api/trades/update_levels":
                trade_id = body.get("id")
                entry_p = body.get("entryPrice")
                sl_p = body.get("slPrice")
                tp_p = body.get("tpPrice")
                ok = update_paper_trade_levels(trade_id, entry_price=entry_p, sl_price=sl_p, tp_price=tp_p)
                return self._send_json({"success": ok})

            elif path == "/api/trades/close":
                trade_id = int(body.get("id"))
                exit_p = float(body.get("exitPrice"))
                reason = body.get("reason", "Manual Close")
                res = close_paper_trade(trade_id, exit_p, reason)
                return self._send_json(res)

            elif path == "/api/trades/activate":
                trade_id = int(body.get("id"))
                fill_p = body.get("fillPrice")
                ok = activate_pending_trade(trade_id, fill_price=fill_p)
                return self._send_json({"success": ok, "id": trade_id})

            elif path == "/api/alerts":
                alert = add_alert(body)
                return self._send_json(alert)

            elif path == "/api/alerts/trigger":
                alert_id = int(body.get("id"))
                ok = mark_alert_triggered(alert_id)
                return self._send_json({"success": ok})

            elif path == "/api/watchlist":
                symbol = body.get("symbol")
                name = body.get("displayName")
                cat = body.get("category", "CRYPTO")
                source = body.get("source", "BINANCE")
                item = add_watchlist_symbol(symbol, name, cat, source)
                return self._send_json(item)

            elif path == "/api/datasets/import":
                raw_data = body.get("data")
                symbol = body.get("symbol", "CUSTOM_SYM").upper().strip()
                interval = body.get("interval", "1d").strip()
                disp_name = body.get("displayName", symbol)
                candles = parse_imported_candles(raw_data)
                res = save_custom_dataset(symbol, interval, candles, display_name=disp_name)
                return self._send_json(res)

            return self._send_json({"error": f"Endpoint not found: {path}"}, status=HTTPStatus.NOT_FOUND)

        except Exception as e:
            logger.error(f"Error handling POST {path}: {e}", exc_info=True)
            return self._send_json({"error": str(e)}, status=HTTPStatus.INTERNAL_SERVER_ERROR)

    def do_DELETE(self):
        parsed = urlparse(self.path)
        path = parsed.path
        qs = parse_qs(parsed.query)

        try:
            if path == "/api/drawings":
                drawing_id = qs.get("id", [None])[0]
                symbol = qs.get("symbol", [None])[0]
                deleted = delete_drawing(drawing_id=drawing_id, symbol=symbol)
                return self._send_json({"deleted": deleted})

            elif path == "/api/trades":
                trade_id = int(qs.get("id", [0])[0])
                ok = delete_paper_trade(trade_id)
                return self._send_json({"success": ok, "id": trade_id})

            elif path == "/api/scripts":
                script_id = int(qs.get("id", [0])[0])
                ok = delete_custom_script(script_id)
                return self._send_json({"success": ok})

            elif path == "/api/alerts":
                alert_id = int(qs.get("id", [0])[0])
                ok = delete_alert(alert_id)
                return self._send_json({"success": ok})

            elif path == "/api/watchlist":
                symbol = qs.get("symbol", [""])[0]
                ok = remove_watchlist_symbol(symbol)
                return self._send_json({"success": ok})

            return self._send_json({"error": "Not Found"}, status=HTTPStatus.NOT_FOUND)

        except Exception as e:
            logger.error(f"Error handling DELETE {path}: {e}", exc_info=True)
            return self._send_json({"error": str(e)}, status=HTTPStatus.INTERNAL_SERVER_ERROR)


def run_server(port=PORT):
    init_db()
    os.makedirs(WEB_DIR, exist_ok=True)
    server_address = ("127.0.0.1", port)
    httpd = ThreadedHTTPServer(server_address, StudioRequestHandler)
    print(f"\n=======================================================")
    print(f"🚀 OmniChart Studio Server Running on http://127.0.0.1:{port}")
    print(f"100% Private & Local TradingView Analogue")
    print(f"Zero Cloud / Zero Auth Required")
    print(f"=======================================================\n")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server gracefully...")
        httpd.shutdown()


if __name__ == "__main__":
    run_server()
