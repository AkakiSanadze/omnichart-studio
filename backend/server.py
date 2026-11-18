"""
OmniChart Studio - Multi-Threaded Local HTTP & REST API Server
Runs on http://127.0.0.1:8788
100% Private, Local, Zero External Dependencies (Python 3.12 Standard Library).
"""

import json
import logging
import mimetypes
import os
import re
import sys
import threading
import time
from http import HTTPStatus
from http.server import HTTPServer, SimpleHTTPRequestHandler
from socketserver import ThreadingMixIn
from urllib.parse import parse_qs, urlparse

SYMBOL_REGEX = re.compile(r"^[A-Za-z0-9._=\-^]{1,20}$")

def is_valid_symbol(symbol: str) -> bool:
    return bool(symbol and SYMBOL_REGEX.match(symbol.strip()))

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from backend.database import (
    init_db, get_workspaces, save_workspace, activate_workspace, delete_workspace,
    get_drawings, save_drawing, delete_drawing,
    get_custom_scripts, save_custom_script, delete_custom_script,
    get_paper_trades, open_paper_trade, activate_pending_trade, delete_paper_trade,
    update_paper_trade_levels, close_paper_trade, update_paper_trade_journal,
    get_alerts, add_alert, mark_alert_triggered, delete_alert,
    get_watchlist, add_watchlist_symbol, remove_watchlist_symbol, reorder_watchlist,
    save_custom_dataset, get_custom_dataset,
    export_full_backup, import_full_backup, _UNSET
)
from backend.market_data import (
    get_klines, get_orderbook_walls, get_watchlist_tickers, parse_imported_candles,
    get_futures_metrics
)
import importlib
from api.calendar import _fetch_calendar
from api.sync import _handle_sync_request
from api.yahoo import (
    get_quotes_batch as yf_get_quotes,
    get_klines_data as yf_get_klines,
    SYMBOL_REGEX as YF_SYMBOL_REGEX,
    ALLOWED_RANGES as YF_ALLOWED_RANGES
)

try:
    _push_vapid_mod = importlib.import_module("api.push-vapid")
    _get_vapid_data = getattr(_push_vapid_mod, "_get_vapid_data", None)
except Exception:
    _get_vapid_data = None

try:
    _push_send_mod = importlib.import_module("api.push-send")
    _handle_push_send = getattr(_push_send_mod, "_handle_push_send", None)
except Exception:
    _handle_push_send = None

logger = logging.getLogger("OmniChartServer")
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")

PORT = 8788
WEB_DIR = os.path.join(BASE_DIR, "web")

# --- Live Hermes Agent Command Bridge State ---
_AGENT_LOCK = threading.Lock()
_AGENT_CMD_QUEUE = []
_AGENT_LIVE_STATE = {}
_AGENT_CMD_COUNTER = 0


class ThreadedHTTPServer(ThreadingMixIn, HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


class StudioRequestHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=WEB_DIR, **kwargs)

    def log_message(self, format, *args):
        logger.info("%s - [%s] %s" % (self.client_address[0], self.log_date_time_string(), format % args))

    def _is_safe_host(self) -> bool:
        host = self.headers.get("Host", "").strip().lower()
        if not host:
            return False
        srv_port = getattr(getattr(self, "server", None), "server_port", PORT)
        allowed = {
            f"127.0.0.1:{srv_port}", f"localhost:{srv_port}", "127.0.0.1", "localhost",
            f"[::1]:{srv_port}", "[::1]",
            f"127.0.0.1:{PORT}", f"localhost:{PORT}", f"[::1]:{PORT}"
        }
        return host in allowed

    def _is_safe_origin(self) -> bool:
        origin = self.headers.get("Origin")
        if not origin:
            referer = self.headers.get("Referer")
            if referer:
                try:
                    parsed_ref = urlparse(referer)
                    origin = f"{parsed_ref.scheme}://{parsed_ref.netloc}"
                except Exception:
                    return False
        if not origin:
            return True
        try:
            parsed = urlparse(origin)
            netloc = parsed.netloc.lower()
            srv_port = getattr(getattr(self, "server", None), "server_port", PORT)
            allowed = {
                f"127.0.0.1:{srv_port}", f"localhost:{srv_port}", "127.0.0.1", "localhost",
                f"[::1]:{srv_port}", "[::1]",
                f"127.0.0.1:{PORT}", f"localhost:{PORT}", f"[::1]:{PORT}"
            }
            return netloc in allowed
        except Exception:
            return False

    def _send_json(self, data, status=HTTPStatus.OK):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        origin = self.headers.get("Origin")
        if origin and self._is_safe_origin():
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        self.end_headers()
        self.wfile.write(body)

    def _read_json_body(self) -> dict:
        content_len_header = self.headers.get("Content-Length")
        if not content_len_header:
            return {}
        try:
            content_len = int(content_len_header)
        except ValueError:
            raise ValueError("Invalid Content-Length header")
        if content_len < 0 or content_len > 10 * 1024 * 1024:
            raise ValueError("Content-Length exceeds permitted bounds (max 10MB)")
        if content_len == 0:
            return {}
        raw = self.rfile.read(content_len).decode("utf-8")
        if not raw.strip():
            return {}
        return json.loads(raw)

    def guess_type(self, path):
        p = urlparse(self.path).path if hasattr(self, "path") else str(path)
        if p == "/sw.js" or p.endswith("/sw.js"):
            return "application/javascript; charset=utf-8"
        if p == "/manifest.json" or p.endswith("/manifest.json"):
            return "application/manifest+json; charset=utf-8"
        ctype = super().guess_type(path)
        if ctype == "application/javascript" or str(path).endswith(".js"):
            return "application/javascript; charset=utf-8"
        return ctype

    def end_headers(self):
        # Set Service Worker scope and no-cache headers cleanly without duplicating Content-Type
        if hasattr(self, "path"):
            p = urlparse(self.path).path
            if p == "/sw.js" or p.endswith("/sw.js"):
                self.send_header("Service-Worker-Allowed", "/")
                self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
        super().end_headers()

    def do_OPTIONS(self):
        if not self._is_safe_host() or not self._is_safe_origin():
            self.send_response(HTTPStatus.FORBIDDEN)
            self.end_headers()
            return
        self.send_response(HTTPStatus.NO_CONTENT)
        origin = self.headers.get("Origin")
        if origin and self._is_safe_origin():
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        self.end_headers()

    def do_GET(self):
        if not self._is_safe_host():
            return self._send_json({"error": "Forbidden Host header"}, status=HTTPStatus.FORBIDDEN)
        if not self._is_safe_origin():
            return self._send_json({"error": "Forbidden Origin"}, status=HTTPStatus.FORBIDDEN)

        parsed = urlparse(self.path)
        path = parsed.path
        qs = parse_qs(parsed.query)

        try:
            # API Routes
            if path == "/api/status":
                srv_port = getattr(getattr(self, "server", None), "server_port", PORT)
                return self._send_json({"status": "running", "name": "OmniChart Studio", "port": srv_port})

            elif path == "/api/klines":
                symbol = qs.get("symbol", ["BTCUSDT"])[0].upper().strip()
                if not is_valid_symbol(symbol):
                    return self._send_json({"error": "Invalid symbol format"}, status=HTTPStatus.BAD_REQUEST)
                interval = qs.get("interval", ["1h"])[0]
                limit = int(qs.get("limit", ["500"])[0])
                end_time = qs.get("endTime", [None])[0]
                res = get_klines(symbol=symbol, interval=interval, limit=limit, end_time=end_time)
                return self._send_json(res)

            elif path == "/api/orderbook":
                symbol = qs.get("symbol", ["BTCUSDT"])[0].upper().strip()
                if not is_valid_symbol(symbol):
                    return self._send_json({"error": "Invalid symbol format"}, status=HTTPStatus.BAD_REQUEST)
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
                if symbol:
                    symbol = symbol.upper().strip()
                    if not is_valid_symbol(symbol):
                        return self._send_json({"error": "Invalid symbol format"}, status=HTTPStatus.BAD_REQUEST)
                res = get_drawings(symbol=symbol)
                return self._send_json(res)

            elif path == "/api/scripts":
                res = get_custom_scripts()
                return self._send_json(res)

            elif path == "/api/trades":
                symbol = qs.get("symbol", [None])[0]
                if symbol:
                    symbol = symbol.upper().strip()
                    if not is_valid_symbol(symbol):
                        return self._send_json({"error": "Invalid symbol format"}, status=HTTPStatus.BAD_REQUEST)
                status = qs.get("status", [None])[0]
                res = get_paper_trades(symbol=symbol, status=status)
                return self._send_json(res)

            elif path == "/api/alerts":
                symbol = qs.get("symbol", [None])[0]
                if symbol:
                    symbol = symbol.upper().strip()
                    if not is_valid_symbol(symbol):
                        return self._send_json({"error": "Invalid symbol format"}, status=HTTPStatus.BAD_REQUEST)
                res = get_alerts(symbol=symbol)
                return self._send_json(res)

            elif path == "/api/backup":
                res = export_full_backup()
                return self._send_json(res)

            elif path == "/api/futures":
                symbol = qs.get("symbol", ["BTCUSDT"])[0].upper().strip()
                if not is_valid_symbol(symbol):
                    return self._send_json({"error": "Invalid symbol format"}, status=HTTPStatus.BAD_REQUEST)
                metric = qs.get("metric", ["all"])[0].lower().strip()
                interval = qs.get("interval", ["1h"])[0].strip()
                limit = int(qs.get("limit", [100])[0])
                res = get_futures_metrics(symbol=symbol, metric=metric, interval=interval, limit=limit)
                return self._send_json(res)

            elif path == "/api/agent/poll":
                with _AGENT_LOCK:
                    cmds = list(_AGENT_CMD_QUEUE)
                    _AGENT_CMD_QUEUE.clear()
                return self._send_json({"ok": True, "commands": cmds})

            elif path == "/api/agent/state":
                with _AGENT_LOCK:
                    live = dict(_AGENT_LIVE_STATE)
                ws = get_workspaces()
                active_ws = next((w for w in ws if w.get("isActive")), ws[0] if ws else None)
                open_trades = get_paper_trades(status="OPEN")
                alerts = get_alerts()
                return self._send_json({
                    "ok": True,
                    "serverPort": getattr(getattr(self, "server", None), "server_port", PORT),
                    "activeWorkspace": active_ws,
                    "openTrades": open_trades,
                    "alerts": alerts,
                    "liveBrowser": live if live else None
                })

            elif path == "/api/calendar":
                body, status = _fetch_calendar()
                if isinstance(body, bytes):
                    self.send_response(status)
                    self.send_header("Content-Type", "application/json; charset=utf-8")
                    self.send_header("Content-Length", str(len(body)))
                    origin = self.headers.get("Origin")
                    if origin and self._is_safe_origin():
                        self.send_header("Access-Control-Allow-Origin", origin)
                    self.end_headers()
                    self.wfile.write(body)
                    return
                return self._send_json(body, status=HTTPStatus(status))

            elif path == "/api/push-vapid":
                if _get_vapid_data:
                    data, status = _get_vapid_data()
                    return self._send_json(data, status=HTTPStatus(status))
                key = os.environ.get("VAPID_PUBLIC_KEY", "").strip()
                if not key:
                    return self._send_json({"error": "VAPID not configured"}, status=HTTPStatus.INTERNAL_SERVER_ERROR)
                return self._send_json({"publicKey": key})

            elif path == "/api/yahoo":
                if "quote" in qs:
                    raw_quote = qs.get("quote", [""])[0]
                    symbols = [s.strip().upper() for s in raw_quote.split(",") if s.strip()]
                    if not symbols or len(symbols) > 50 or not all(YF_SYMBOL_REGEX.match(s) for s in symbols):
                        return self._send_json({"error": "Invalid symbols in quote parameter"}, status=HTTPStatus.BAD_REQUEST)
                    results = yf_get_quotes(symbols)
                    return self._send_json(results)
                symbol = qs.get("symbol", [None])[0]
                if symbol:
                    symbol = symbol.strip().upper()
                    if not YF_SYMBOL_REGEX.match(symbol):
                        return self._send_json({"error": "Invalid symbol format"}, status=HTTPStatus.BAD_REQUEST)
                    interval = qs.get("interval", ["1d"])[0]
                    range_param = qs.get("range", [None])[0]
                    if range_param and range_param.strip().lower() not in YF_ALLOWED_RANGES:
                        return self._send_json({"error": "Invalid range parameter"}, status=HTTPStatus.BAD_REQUEST)
                    data = yf_get_klines(symbol, interval=interval, range_param=range_param)
                    return self._send_json(data)
                return self._send_json({"error": "Missing symbol or quote query parameter"}, status=HTTPStatus.BAD_REQUEST)

            # Static Files (index.html, styles.css, js files)
            return super().do_GET()

        except Exception as e:
            logger.error(f"Error handling GET {path}: {e}", exc_info=True)
            return self._send_json({"error": str(e)}, status=HTTPStatus.INTERNAL_SERVER_ERROR)

    def do_POST(self):
        if not self._is_safe_host():
            return self._send_json({"error": "Forbidden Host header"}, status=HTTPStatus.FORBIDDEN)
        if not self._is_safe_origin():
            return self._send_json({"error": "Forbidden Origin"}, status=HTTPStatus.FORBIDDEN)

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
                sym = (body.get("symbol") or "BTCUSDT").upper().strip()
                if not is_valid_symbol(sym):
                    return self._send_json({"error": "Invalid symbol format"}, status=HTTPStatus.BAD_REQUEST)
                saved = save_drawing(body)
                return self._send_json(saved)

            elif path == "/api/scripts":
                saved = save_custom_script(body)
                return self._send_json(saved)

            elif path in ("/api/trades", "/api/trades/open"):
                sym = (body.get("symbol") or "BTCUSDT").upper().strip()
                if not is_valid_symbol(sym):
                    return self._send_json({"error": "Invalid symbol format"}, status=HTTPStatus.BAD_REQUEST)
                trade = open_paper_trade(body)
                return self._send_json(trade)

            elif path == "/api/trades/update_levels":
                trade_id = body.get("id")
                entry_p = body.get("entryPrice", _UNSET)
                sl_p = body.get("slPrice", _UNSET)
                tp_p = body.get("tpPrice", _UNSET)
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

            elif path == "/api/trades/journal":
                trade_id = int(body.get("id"))
                setup_tag = body.get("setupTag", "")
                notes = body.get("notes", "")
                res = update_paper_trade_journal(trade_id, setup_tag=setup_tag, notes=notes)
                return self._send_json(res)

            elif path == "/api/alerts":
                sym = (body.get("symbol") or "BTCUSDT").upper().strip()
                if not is_valid_symbol(sym):
                    return self._send_json({"error": "Invalid symbol format"}, status=HTTPStatus.BAD_REQUEST)
                alert = add_alert(body)
                return self._send_json(alert)

            elif path == "/api/alerts/trigger":
                alert_id = int(body.get("id"))
                ok = mark_alert_triggered(alert_id)
                return self._send_json({"success": ok})

            elif path == "/api/watchlist":
                symbol = (body.get("symbol") or "").upper().strip()
                if not is_valid_symbol(symbol):
                    return self._send_json({"error": "Invalid symbol format"}, status=HTTPStatus.BAD_REQUEST)
                name = body.get("displayName")
                cat = body.get("category", "CRYPTO")
                source = body.get("source", "BINANCE")
                item = add_watchlist_symbol(symbol, name, cat, source)
                return self._send_json(item)

            elif path == "/api/watchlist/reorder":
                symbols = body.get("symbols", [])
                if isinstance(symbols, list):
                    ok = reorder_watchlist(symbols)
                    return self._send_json({"success": ok})
                return self._send_json({"error": "symbols array expected"}, status=HTTPStatus.BAD_REQUEST)

            elif path == "/api/datasets/import":
                raw_data = body.get("data")
                symbol = body.get("symbol", "CUSTOM_SYM").upper().strip()
                if not is_valid_symbol(symbol):
                    return self._send_json({"error": "Invalid symbol format"}, status=HTTPStatus.BAD_REQUEST)
                interval = body.get("interval", "1d").strip()
                disp_name = (body.get("displayName") or symbol).strip()[:50]
                candles = parse_imported_candles(raw_data)
                res = save_custom_dataset(symbol, interval, candles, display_name=disp_name)
                return self._send_json(res)

            elif path == "/api/restore":
                res = import_full_backup(body)
                return self._send_json(res)

            elif path == "/api/sync":
                payload_bytes = json.dumps(body, ensure_ascii=False).encode("utf-8")
                res, status = _handle_sync_request(payload_bytes)
                return self._send_json(res, status=HTTPStatus(status))

            elif path == "/api/push-send":
                if not _handle_push_send:
                    return self._send_json({"ok": False, "error": "push-send module unavailable"}, status=HTTPStatus.NOT_IMPLEMENTED)
                payload_bytes = json.dumps(body, ensure_ascii=False).encode("utf-8")
                res, status = _handle_push_send(payload_bytes)
                return self._send_json(res, status=HTTPStatus(status))

            elif path == "/api/agent/command":
                global _AGENT_CMD_COUNTER
                action = body.get("action")
                if not action:
                    return self._send_json({"error": "Missing action field"}, status=HTTPStatus.BAD_REQUEST)
                with _AGENT_LOCK:
                    _AGENT_CMD_COUNTER += 1
                    cmd_id = f"cmd_{_AGENT_CMD_COUNTER}_{int(time.time()*1000)}"
                    cmd_item = {
                        "id": cmd_id,
                        "action": action,
                        "params": body.get("params", {}),
                        "timestamp": int(time.time() * 1000)
                    }
                    _AGENT_CMD_QUEUE.append(cmd_item)
                    if len(_AGENT_CMD_QUEUE) > 100:
                        _AGENT_CMD_QUEUE.pop(0)
                    queued_count = len(_AGENT_CMD_QUEUE)
                return self._send_json({"ok": True, "commandId": cmd_id, "queued": queued_count})

            elif path == "/api/agent/state":
                with _AGENT_LOCK:
                    _AGENT_LIVE_STATE.clear()
                    _AGENT_LIVE_STATE.update(body)
                return self._send_json({"ok": True})

            return self._send_json({"error": f"Endpoint not found: {path}"}, status=HTTPStatus.NOT_FOUND)

        except Exception as e:
            logger.error(f"Error handling POST {path}: {e}", exc_info=True)
            return self._send_json({"error": str(e)}, status=HTTPStatus.INTERNAL_SERVER_ERROR)

    def do_DELETE(self):
        if not self._is_safe_host():
            return self._send_json({"error": "Forbidden Host header"}, status=HTTPStatus.FORBIDDEN)
        if not self._is_safe_origin():
            return self._send_json({"error": "Forbidden Origin"}, status=HTTPStatus.FORBIDDEN)

        parsed = urlparse(self.path)
        path = parsed.path
        qs = parse_qs(parsed.query)

        try:
            if path == "/api/workspaces":
                ws_id = int(qs.get("id", [0])[0])
                ok = delete_workspace(ws_id)
                return self._send_json({"success": ok, "id": ws_id})

            elif path == "/api/drawings":
                drawing_id = qs.get("id", [None])[0]
                symbol = qs.get("symbol", [None])[0]
                if symbol:
                    symbol = symbol.upper().strip()
                    if not is_valid_symbol(symbol):
                        return self._send_json({"error": "Invalid symbol format"}, status=HTTPStatus.BAD_REQUEST)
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
                symbol = qs.get("symbol", [""])[0].upper().strip()
                if not is_valid_symbol(symbol):
                    return self._send_json({"error": "Invalid symbol format"}, status=HTTPStatus.BAD_REQUEST)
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
