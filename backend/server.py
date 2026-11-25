"""
OmniChart Studio - Multi-Threaded Local HTTP & REST API Server
Runs on http://127.0.0.1:8788
100% Private, Local, Zero External Dependencies (Python 3.12 Standard Library).
"""

import json
import logging
import os
import re
import signal
import sys
import threading
import time
from http import HTTPStatus
from http.server import HTTPServer, SimpleHTTPRequestHandler
from socketserver import ThreadingMixIn
from urllib.parse import parse_qs, urlparse

SYMBOL_REGEX = re.compile(r"^(?:(?:POLY|PM|KALSHI|KL):[A-Za-z0-9._\-]{1,64}|[A-Za-z0-9._=\-^]{1,20})$", re.IGNORECASE)


def is_valid_symbol(symbol: str) -> bool:
    return bool(isinstance(symbol, str) and symbol.strip() and ".." not in symbol and SYMBOL_REGEX.match(symbol.strip()))


BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from api._common import PayloadTooLargeError

from backend.database import (
    init_db, get_workspaces, save_workspace, activate_workspace, delete_workspace,
    get_drawings, save_drawing, delete_drawing,
    get_custom_scripts, save_custom_script, delete_custom_script,
    get_paper_trades, open_paper_trade, activate_pending_trade, delete_paper_trade,
    update_paper_trade_levels, close_paper_trade, update_paper_trade_journal,
    get_alerts, add_alert, mark_alert_triggered, delete_alert,
    get_watchlist, add_watchlist_symbol, remove_watchlist_symbol, reorder_watchlist,
    save_custom_dataset, export_full_backup, import_full_backup, reset_studio_data,
    normalize_symbol, _UNSET
)
from backend.market_data import (
    get_klines, get_orderbook_walls, get_watchlist_tickers, parse_imported_candles,
    get_futures_metrics, get_btc_lth_inflation, get_stock_fundamentals,
    get_macro_buffett_indicator
)
import importlib
from api.calendar import _fetch_calendar
from api.predictions import (
    _EXECUTOR as _PRED_EXECUTOR,
    is_prediction_symbol,
    list_prediction_markets,
    fetch_prediction_klines,
    fetch_prediction_orderbook,
    fetch_prediction_quote,
    analyze_prediction_orderbook,
    get_prediction_confluence,
)
from api.sync import _handle_sync_data
from api.yahoo import (
    get_quotes_batch as yf_get_quotes,
    get_klines_data as yf_get_klines,
    _allow_http_refresh as yf_allow_http_refresh,
    _is_likely_non_equity_symbol as yf_is_non_equity,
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
    _handle_push_send_data = getattr(_push_send_mod, "_handle_push_send_data", None)
except Exception:
    _handle_push_send_data = None

logger = logging.getLogger("OmniChartServer")
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")

try:
    PORT = int(os.environ.get("OMNICHART_PORT") or 8788)
except (TypeError, ValueError):
    PORT = 8788
WEB_DIR = os.path.join(BASE_DIR, "web")

# --- Live Hermes Agent Command Bridge State ---
_AGENT_LOCK = threading.Lock()
_AGENT_CMD_QUEUE = []
_AGENT_CMD_TTL_MS = 60_000
_AGENT_LIVE_STATE = {}


def _allowed_local_netlocs(srv_port: int) -> set:
    return {
        f"127.0.0.1:{srv_port}", f"localhost:{srv_port}", f"[::1]:{srv_port}",
        "127.0.0.1", "localhost", "[::1]",
    }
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
        return host in _allowed_local_netlocs(srv_port)

    def _is_safe_origin(self) -> bool:
        sec_fetch_site = (self.headers.get("Sec-Fetch-Site") or "").strip().lower()
        if sec_fetch_site == "cross-site":
            return False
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
            return netloc in _allowed_local_netlocs(srv_port)
        except Exception:
            return False

    def _send_cors_headers(self):
        origin = self.headers.get("Origin")
        if origin and self._is_safe_origin():
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
            self.send_header("Vary", "Origin")

    def _send_json(self, data, status=HTTPStatus.OK, extra_headers=None):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(int(status))
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self._send_cors_headers()
        if extra_headers:
            for k, v in extra_headers:
                self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _read_json_body(self) -> dict:
        content_len_header = self.headers.get("Content-Length")
        if not content_len_header:
            return {}
        try:
            content_len = int(content_len_header)
        except ValueError:
            raise ValueError("Invalid Content-Length header")
        if content_len < 0:
            raise ValueError("Invalid Content-Length header")
        if content_len > 10 * 1024 * 1024:
            raise PayloadTooLargeError("Content-Length exceeds permitted bounds (max 10MB)")
        if content_len == 0:
            return {}
        raw = self.rfile.read(content_len).decode("utf-8")
        if not raw.strip():
            return {}
        parsed = json.loads(raw)
        if not isinstance(parsed, dict):
            raise ValueError("JSON body must be an object")
        return parsed

    def list_directory(self, path):
        self.send_error(HTTPStatus.FORBIDDEN, "Directory listing disabled")
        return None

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
        self._send_cors_headers()
        self.end_headers()

    def do_HEAD(self):
        return self.do_GET()

    def do_GET(self):
        if not self._is_safe_host():
            return self._send_json({"error": "Forbidden Host header"}, status=HTTPStatus.FORBIDDEN)
        if not self._is_safe_origin():
            return self._send_json({"error": "Forbidden Origin"}, status=HTTPStatus.FORBIDDEN)

        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/") or "/" if parsed.path.startswith("/api/") else parsed.path
        qs = parse_qs(parsed.query)

        try:
            # API Routes
            if path == "/api/status":
                srv_port = getattr(getattr(self, "server", None), "server_port", PORT)
                return self._send_json(
                    {"status": "running", "name": "OmniChart Studio", "mode": "local_sqlite", "port": srv_port},
                    extra_headers=[("Cache-Control", "no-store")],
                )

            elif path == "/api/klines":
                symbol = normalize_symbol(qs.get("symbol", ["BTCUSDT"])[0])
                if not is_valid_symbol(symbol):
                    return self._send_json({"error": "Invalid symbol format"}, status=HTTPStatus.BAD_REQUEST)
                interval = qs.get("interval", ["1h"])[0]
                limit = max(1, min(1000, int(qs.get("limit", ["500"])[0])))
                end_time = qs.get("endTime", [None])[0]
                res = get_klines(symbol=symbol, interval=interval, limit=limit, end_time=end_time)
                return self._send_json(res)

            elif path == "/api/orderbook":
                symbol = normalize_symbol(qs.get("symbol", ["BTCUSDT"])[0])
                if not is_valid_symbol(symbol):
                    return self._send_json({"error": "Invalid symbol format"}, status=HTTPStatus.BAD_REQUEST)
                limit = max(1, min(1000, int(qs.get("limit", ["100"])[0])))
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
                    symbol = normalize_symbol(symbol)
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
                    symbol = normalize_symbol(symbol)
                    if not is_valid_symbol(symbol):
                        return self._send_json({"error": "Invalid symbol format"}, status=HTTPStatus.BAD_REQUEST)
                status = qs.get("status", [None])[0]
                res = get_paper_trades(symbol=symbol, status=status)
                return self._send_json(res)

            elif path == "/api/alerts":
                symbol = qs.get("symbol", [None])[0]
                if symbol:
                    symbol = normalize_symbol(symbol)
                    if not is_valid_symbol(symbol):
                        return self._send_json({"error": "Invalid symbol format"}, status=HTTPStatus.BAD_REQUEST)
                res = get_alerts(symbol=symbol)
                return self._send_json(res)

            elif path == "/api/backup":
                res = export_full_backup()
                return self._send_json(res, extra_headers=[("Cache-Control", "no-store")])

            elif path == "/api/futures":
                symbol = qs.get("symbol", ["BTCUSDT"])[0].upper().strip()
                if not is_valid_symbol(symbol):
                    return self._send_json({"error": "Invalid symbol format"}, status=HTTPStatus.BAD_REQUEST)
                metric = qs.get("metric", ["all"])[0].lower().strip()
                interval = qs.get("interval", ["1h"])[0].strip()
                limit = max(10, min(500, int(qs.get("limit", [100])[0])))
                res = get_futures_metrics(symbol=symbol, metric=metric, interval=interval, limit=limit)
                return self._send_json(res)

            elif path == "/api/onchain/btc-lth-inflation":
                want_refresh = qs.get("refresh", ["0"])[0].lower() in ("1", "true", "yes")
                force_refresh = want_refresh and yf_allow_http_refresh("onchain:btc_lth")
                try:
                    smooth_days = int(qs.get("smoothDays", [365])[0])
                except (ValueError, TypeError):
                    return self._send_json({"ok": False, "error": "Invalid smoothDays parameter"}, status=HTTPStatus.BAD_REQUEST)
                try:
                    nominal_sma_days = int(qs.get("nominalSmaDays", [7])[0])
                except (ValueError, TypeError):
                    return self._send_json({"ok": False, "error": "Invalid nominalSmaDays parameter"}, status=HTTPStatus.BAD_REQUEST)
                res = get_btc_lth_inflation(force_refresh=force_refresh, smooth_days=smooth_days, nominal_sma_days=nominal_sma_days)
                return self._send_json(res, status=HTTPStatus.OK if res.get("ok") else HTTPStatus.BAD_GATEWAY)

            elif path == "/api/predictions":
                action = (qs.get("action", ["list"])[0] or "list").strip().lower()
                if action == "list":
                    res = list_prediction_markets(
                        provider=qs.get("provider", ["all"])[0],
                        category=qs.get("category", ["all"])[0],
                        query=qs.get("q", [""])[0],
                        sort=qs.get("sort", ["volume"])[0],
                        limit=int(qs.get("limit", ["60"])[0]),
                        force_refresh=qs.get("refresh", ["0"])[0].lower() in ("1", "true", "yes"),
                    )
                    return self._send_json(res)
                elif action == "klines":
                    symbol = normalize_symbol(qs.get("symbol", [""])[0])
                    if not is_prediction_symbol(symbol) or not is_valid_symbol(symbol):
                        return self._send_json({"error": "Invalid prediction symbol"}, status=HTTPStatus.BAD_REQUEST)
                    interval = qs.get("interval", ["1h"])[0]
                    limit = max(1, min(1000, int(qs.get("limit", ["500"])[0])))
                    end_time = qs.get("endTime", [None])[0]
                    res = fetch_prediction_klines(symbol=symbol, interval=interval, limit=limit, end_time=end_time)
                    return self._send_json(res)
                elif action == "orderbook":
                    symbol = normalize_symbol(qs.get("symbol", [""])[0])
                    if not is_prediction_symbol(symbol) or not is_valid_symbol(symbol):
                        return self._send_json({"error": "Invalid prediction symbol"}, status=HTTPStatus.BAD_REQUEST)
                    limit = max(1, min(500, int(qs.get("limit", ["100"])[0])))
                    raw_ob = fetch_prediction_orderbook(symbol=symbol, limit=limit)
                    analyzed = analyze_prediction_orderbook(
                        raw_ob["symbol"], raw_ob["bids"], raw_ob["asks"],
                        source=raw_ob["source"], limit=limit,
                    )
                    if raw_ob.get("meta"):
                        analyzed["meta"] = raw_ob["meta"]
                    return self._send_json(analyzed)
                elif action == "quote":
                    raw_syms = qs.get("symbols", [None])[0]
                    if raw_syms:
                        syms = [normalize_symbol(s) for s in raw_syms.split(",") if is_prediction_symbol(s) and is_valid_symbol(s)]
                        futs = [_PRED_EXECUTOR.submit(fetch_prediction_quote, s) for s in syms[:30]]
                        quotes = [f.result() for f in futs]
                        return self._send_json(quotes)
                    symbol = normalize_symbol(qs.get("symbol", [""])[0])
                    if not is_prediction_symbol(symbol) or not is_valid_symbol(symbol):
                        return self._send_json({"error": "Invalid prediction symbol"}, status=HTTPStatus.BAD_REQUEST)
                    return self._send_json(fetch_prediction_quote(symbol))
                elif action == "confluence":
                    symbol = normalize_symbol(qs.get("symbol", [""])[0])
                    if symbol and not is_valid_symbol(symbol):
                        return self._send_json({"error": "Invalid symbol parameter"}, status=HTTPStatus.BAD_REQUEST)
                    return self._send_json(get_prediction_confluence(symbol))
                return self._send_json({"error": f"Unknown predictions action: {action}"}, status=HTTPStatus.BAD_REQUEST)

            elif path == "/api/agent/poll":
                now_ms = int(time.time() * 1000)
                with _AGENT_LOCK:
                    cmds = [c for c in _AGENT_CMD_QUEUE if (now_ms - c.get("timestamp", 0)) <= _AGENT_CMD_TTL_MS]
                    if self.command != "HEAD":
                        _AGENT_CMD_QUEUE.clear()
                return self._send_json({"ok": True, "commands": cmds}, extra_headers=[("Cache-Control", "no-store")])

            elif path == "/api/agent/state":
                now_ms = int(time.time() * 1000)
                with _AGENT_LOCK:
                    live = dict(_AGENT_LIVE_STATE)
                    if live and (now_ms - int(live.get("_serverUpdatedMs", 0))) > _AGENT_CMD_TTL_MS:
                        _AGENT_LIVE_STATE.clear()
                        live = {}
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
                    "liveBrowser": {k: v for k, v in live.items() if k != "_serverUpdatedMs"} if live else None
                })

            elif path == "/api/calendar":
                body, status, is_stale = _fetch_calendar(return_stale=True)
                cache_ctrl = "no-store" if status != 200 else ("public, max-age=60" if is_stale else "public, max-age=600")
                self.send_response(int(status))
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.send_header("Cache-Control", cache_ctrl)
                self._send_cors_headers()
                self.end_headers()
                if self.command != "HEAD":
                    self.wfile.write(body)
                return

            elif path == "/api/push-vapid":
                if _get_vapid_data:
                    data, status = _get_vapid_data()
                    return self._send_json(data, status=int(status), extra_headers=[("Cache-Control", "no-store")])
                return self._send_json({"error": "push-vapid module unavailable"}, status=HTTPStatus.NOT_IMPLEMENTED, extra_headers=[("Cache-Control", "no-store")])

            elif path == "/api/fundamentals":
                symbol = normalize_symbol(qs.get("symbol", [""])[0] or "")
                if not symbol or ".." in symbol or len(symbol) > 80 or (not yf_is_non_equity(symbol) and not YF_SYMBOL_REGEX.match(symbol)):
                    return self._send_json({"error": "Invalid or missing symbol parameter"}, status=HTTPStatus.BAD_REQUEST)
                want_refresh = qs.get("refresh", ["0"])[0].lower() in ("1", "true", "yes")
                force_refresh = want_refresh and yf_allow_http_refresh(f"fund:{symbol}")
                res = get_stock_fundamentals(symbol, force_refresh=force_refresh)
                return self._send_json(res, status=HTTPStatus.OK if res.get("ok") else HTTPStatus.BAD_GATEWAY)

            elif path == "/api/macro/buffett":
                want_refresh = qs.get("refresh", ["0"])[0].lower() in ("1", "true", "yes")
                force_refresh = want_refresh and yf_allow_http_refresh("macro_buffett")
                res = get_macro_buffett_indicator(force_refresh=force_refresh)
                return self._send_json(res, status=HTTPStatus.OK if res.get("ok") else HTTPStatus.BAD_GATEWAY)

            elif path == "/api/yahoo":
                want_refresh = qs.get("refresh", ["0"])[0].lower() in ("1", "true", "yes")
                if "macro_buffett" in qs:
                    force_refresh = want_refresh and yf_allow_http_refresh("macro_buffett")
                    res = get_macro_buffett_indicator(force_refresh=force_refresh)
                    return self._send_json(res, status=HTTPStatus.OK if res.get("ok") else HTTPStatus.BAD_GATEWAY)
                if "fundamentals" in qs:
                    fund_sym = normalize_symbol(qs.get("fundamentals", [""])[0] or "")
                    if not fund_sym or ".." in fund_sym or len(fund_sym) > 80 or (not yf_is_non_equity(fund_sym) and not YF_SYMBOL_REGEX.match(fund_sym)):
                        return self._send_json({"error": "Invalid symbol format"}, status=HTTPStatus.BAD_REQUEST)
                    force_refresh = want_refresh and yf_allow_http_refresh(f"fund:{fund_sym}")
                    res = get_stock_fundamentals(fund_sym, force_refresh=force_refresh)
                    return self._send_json(res, status=HTTPStatus.OK if res.get("ok") else HTTPStatus.BAD_GATEWAY)
                if "quote" in qs:
                    raw_quote = qs.get("quote", [""])[0]
                    symbols = [s.strip().upper() for s in raw_quote.split(",") if s.strip()]
                    if not symbols or len(symbols) > 150 or not all(".." not in s and YF_SYMBOL_REGEX.match(s) for s in symbols):
                        return self._send_json({"error": "Invalid symbols in quote parameter"}, status=HTTPStatus.BAD_REQUEST)
                    try:
                        results = yf_get_quotes(symbols)
                        return self._send_json(results)
                    except Exception as upstream_err:
                        return self._send_json({"error": str(upstream_err)}, status=HTTPStatus.BAD_GATEWAY)
                symbol = qs.get("symbol", [None])[0]
                if symbol:
                    symbol = symbol.strip().upper()
                    if ".." in symbol or not YF_SYMBOL_REGEX.match(symbol):
                        return self._send_json({"error": "Invalid symbol format"}, status=HTTPStatus.BAD_REQUEST)
                    interval = qs.get("interval", ["1d"])[0]
                    range_param = qs.get("range", [None])[0]
                    if range_param and range_param.strip().lower() not in YF_ALLOWED_RANGES:
                        return self._send_json({"error": "Invalid range parameter"}, status=HTTPStatus.BAD_REQUEST)
                    raw_p2 = qs.get("period2", [None])[0]
                    period2 = None
                    if raw_p2 is not None and raw_p2.strip() != "":
                        period2 = int(raw_p2)
                        if period2 <= 0:
                            raise ValueError("period2 must be positive")
                    try:
                        data = yf_get_klines(symbol, interval=interval, range_param=range_param, period2=period2)
                        return self._send_json(data)
                    except Exception as upstream_err:
                        return self._send_json({"error": str(upstream_err)}, status=HTTPStatus.BAD_GATEWAY)
                return self._send_json({"error": "Missing symbol or quote query parameter"}, status=HTTPStatus.BAD_REQUEST)

            elif path.startswith("/api/"):
                return self._send_json({"error": f"Endpoint not found: {path}"}, status=HTTPStatus.NOT_FOUND)

            # Static Files (index.html, styles.css, js files)
            if self.command == "HEAD":
                return super().do_HEAD()
            return super().do_GET()

        except (ValueError, TypeError) as e:
            return self._send_json({"error": str(e)}, status=HTTPStatus.BAD_REQUEST)
        except Exception as e:
            logger.error(f"Error handling GET {path}: {e}", exc_info=True)
            return self._send_json({"error": str(e)}, status=HTTPStatus.INTERNAL_SERVER_ERROR)

    def do_POST(self):
        if not self._is_safe_host():
            return self._send_json({"error": "Forbidden Host header"}, status=HTTPStatus.FORBIDDEN)
        if not self._is_safe_origin():
            return self._send_json({"error": "Forbidden Origin"}, status=HTTPStatus.FORBIDDEN)

        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/") or "/" if parsed.path.startswith("/api/") else parsed.path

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
                raw_sym = body.get("symbol")
                if raw_sym is not None and not isinstance(raw_sym, str):
                    return self._send_json({"error": "Invalid symbol format"}, status=HTTPStatus.BAD_REQUEST)
                sym = normalize_symbol(raw_sym or "BTCUSDT")
                if not is_valid_symbol(sym):
                    return self._send_json({"error": "Invalid symbol format"}, status=HTTPStatus.BAD_REQUEST)
                body["symbol"] = sym
                saved = save_drawing(body)
                return self._send_json(saved)

            elif path == "/api/scripts":
                saved = save_custom_script(body)
                return self._send_json(saved)

            elif path in ("/api/trades", "/api/trades/open"):
                raw_sym = body.get("symbol")
                if raw_sym is not None and not isinstance(raw_sym, str):
                    return self._send_json({"error": "Invalid symbol format"}, status=HTTPStatus.BAD_REQUEST)
                sym = normalize_symbol(raw_sym or "BTCUSDT")
                if not is_valid_symbol(sym):
                    return self._send_json({"error": "Invalid symbol format"}, status=HTTPStatus.BAD_REQUEST)
                body["symbol"] = sym
                trade = open_paper_trade(body)
                return self._send_json(trade)

            elif path == "/api/trades/update_levels":
                trade_id = int(body.get("id"))
                entry_p = body["entryPrice"] if "entryPrice" in body else (body["entry_price"] if "entry_price" in body else _UNSET)
                sl_p = body["slPrice"] if "slPrice" in body else (body["sl_price"] if "sl_price" in body else _UNSET)
                tp_p = body["tpPrice"] if "tpPrice" in body else (body["tp_price"] if "tp_price" in body else _UNSET)
                allow_trailing = bool(body.get("allowTrailing", body.get("allow_trailing", True)))
                ok = update_paper_trade_levels(trade_id, entry_price=entry_p, sl_price=sl_p, tp_price=tp_p, allow_trailing=allow_trailing)
                return self._send_json({"success": ok})

            elif path == "/api/trades/close":
                trade_id = int(body.get("id"))
                raw_exit = body.get("exitPrice") if "exitPrice" in body else body.get("exit_price")
                exit_p = float(raw_exit)
                reason = body.get("reason") or "Manual Close"
                res = close_paper_trade(trade_id, exit_p, reason)
                return self._send_json(res)

            elif path == "/api/trades/activate":
                trade_id = int(body.get("id"))
                fill_p = body.get("fillPrice") if "fillPrice" in body else body.get("fill_price")
                ok = activate_pending_trade(trade_id, fill_price=fill_p)
                return self._send_json({"success": ok, "id": trade_id})

            elif path == "/api/trades/journal":
                trade_id = int(body.get("id"))
                setup_tag = body["setupTag"] if "setupTag" in body else (body["setup_tag"] if "setup_tag" in body else _UNSET)
                notes = body["notes"] if "notes" in body else _UNSET
                res = update_paper_trade_journal(trade_id, setup_tag=setup_tag, notes=notes)
                return self._send_json(res)

            elif path == "/api/alerts":
                raw_sym = body.get("symbol", "BTCUSDT") if "symbol" not in body else body.get("symbol")
                if not isinstance(raw_sym, str):
                    return self._send_json({"error": "Invalid symbol format"}, status=HTTPStatus.BAD_REQUEST)
                sym = normalize_symbol(raw_sym)
                if not is_valid_symbol(sym):
                    return self._send_json({"error": "Invalid symbol format"}, status=HTTPStatus.BAD_REQUEST)
                body["symbol"] = sym
                alert = add_alert(body)
                return self._send_json(alert)

            elif path == "/api/alerts/trigger":
                alert_id = int(body.get("id"))
                ok = mark_alert_triggered(alert_id)
                return self._send_json({"success": ok})

            elif path == "/api/watchlist":
                raw_sym = body.get("symbol")
                if not isinstance(raw_sym, str):
                    return self._send_json({"error": "Invalid symbol format"}, status=HTTPStatus.BAD_REQUEST)
                symbol = normalize_symbol(raw_sym)
                if not is_valid_symbol(symbol):
                    return self._send_json({"error": "Invalid symbol format"}, status=HTTPStatus.BAD_REQUEST)
                name = body.get("displayName") if "displayName" in body else body.get("display_name")
                if name is not None and not isinstance(name, str):
                    return self._send_json({"error": "displayName must be a string"}, status=HTTPStatus.BAD_REQUEST)
                cat = body.get("category", "CRYPTO")
                if cat is not None and not isinstance(cat, str):
                    return self._send_json({"error": "category must be a string"}, status=HTTPStatus.BAD_REQUEST)
                source = body.get("source", "BINANCE")
                if source is not None and not isinstance(source, str):
                    return self._send_json({"error": "source must be a string"}, status=HTTPStatus.BAD_REQUEST)
                item = add_watchlist_symbol(symbol, name, cat or "CRYPTO", source or "BINANCE")
                return self._send_json(item)

            elif path == "/api/watchlist/reorder":
                symbols = body.get("symbols", [])
                if isinstance(symbols, list):
                    ok = reorder_watchlist(symbols)
                    return self._send_json({"success": ok})
                return self._send_json({"error": "symbols array expected"}, status=HTTPStatus.BAD_REQUEST)

            elif path == "/api/datasets/import":
                raw_data = body.get("data")
                if isinstance(raw_data, (list, dict)):
                    raw_data = json.dumps(raw_data)
                elif not isinstance(raw_data, str):
                    return self._send_json({"error": "data must be CSV/JSON string or array"}, status=HTTPStatus.BAD_REQUEST)
                raw_sym = body.get("symbol")
                if raw_sym is not None and not isinstance(raw_sym, str):
                    return self._send_json({"error": "Invalid symbol format"}, status=HTTPStatus.BAD_REQUEST)
                symbol = (raw_sym or "CUSTOM_SYM").upper().strip()
                if not is_valid_symbol(symbol):
                    return self._send_json({"error": "Invalid symbol format"}, status=HTTPStatus.BAD_REQUEST)
                raw_int = body.get("interval")
                interval = (raw_int if isinstance(raw_int, str) and raw_int.strip() else "1d").strip()
                disp_name = (str(body.get("displayName") or symbol)).strip()[:50]
                candles = parse_imported_candles(raw_data)
                res = save_custom_dataset(symbol, interval, candles, display_name=disp_name)
                return self._send_json(res)

            elif path == "/api/restore":
                res = import_full_backup(body)
                return self._send_json(res)

            elif path == "/api/reset":
                if not isinstance(body, dict) or body.get("confirm") is not True:
                    return self._send_json(
                        {"error": "Explicit confirm=true is required for data reset"},
                        status=HTTPStatus.BAD_REQUEST,
                    )
                cats = body.get("categories")
                if not isinstance(cats, list) or not cats:
                    return self._send_json(
                        {"error": "Non-empty categories list is required"},
                        status=HTTPStatus.BAD_REQUEST,
                    )
                res = reset_studio_data(cats)
                return self._send_json(res, extra_headers=[("Cache-Control", "no-store")])

            elif path == "/api/sync":
                res, status = _handle_sync_data(body)
                return self._send_json(res, status=int(status), extra_headers=[("Cache-Control", "no-store")])

            elif path == "/api/push-send":
                if not _handle_push_send_data:
                    return self._send_json({"ok": False, "error": "push-send module unavailable"}, status=HTTPStatus.NOT_IMPLEMENTED)
                res, status = _handle_push_send_data(body)
                return self._send_json(res, status=int(status), extra_headers=[("Cache-Control", "no-store")])

            elif path == "/api/agent/command":
                global _AGENT_CMD_COUNTER
                action = body.get("action")
                if not action:
                    return self._send_json({"error": "Missing action field"}, status=HTTPStatus.BAD_REQUEST)
                now_ms = int(time.time() * 1000)
                with _AGENT_LOCK:
                    _AGENT_CMD_COUNTER += 1
                    cmd_id = f"cmd_{_AGENT_CMD_COUNTER}_{now_ms}"
                    cmd_item = {
                        "id": cmd_id,
                        "action": action,
                        "params": body.get("params", {}),
                        "timestamp": now_ms
                    }
                    # Prune expired commands and enforce max queue cap
                    _AGENT_CMD_QUEUE[:] = [c for c in _AGENT_CMD_QUEUE if (now_ms - c.get("timestamp", 0)) <= _AGENT_CMD_TTL_MS]
                    _AGENT_CMD_QUEUE.append(cmd_item)
                    if len(_AGENT_CMD_QUEUE) > 100:
                        _AGENT_CMD_QUEUE.pop(0)
                    queued_count = len(_AGENT_CMD_QUEUE)
                return self._send_json({"ok": True, "commandId": cmd_id, "queued": queued_count})

            elif path == "/api/agent/state":
                with _AGENT_LOCK:
                    _AGENT_LIVE_STATE.clear()
                    _AGENT_LIVE_STATE.update(body)
                    _AGENT_LIVE_STATE["_serverUpdatedMs"] = int(time.time() * 1000)
                return self._send_json({"ok": True})

            return self._send_json({"error": f"Endpoint not found: {path}"}, status=HTTPStatus.NOT_FOUND)

        except PayloadTooLargeError as e:
            return self._send_json({"error": str(e)}, status=HTTPStatus.REQUEST_ENTITY_TOO_LARGE)
        except (ValueError, TypeError, json.JSONDecodeError) as e:
            return self._send_json({"error": str(e)}, status=HTTPStatus.BAD_REQUEST)
        except Exception as e:
            logger.error(f"Error handling POST {path}: {e}", exc_info=True)
            return self._send_json({"error": str(e)}, status=HTTPStatus.INTERNAL_SERVER_ERROR)

    def do_DELETE(self):
        if not self._is_safe_host():
            return self._send_json({"error": "Forbidden Host header"}, status=HTTPStatus.FORBIDDEN)
        if not self._is_safe_origin():
            return self._send_json({"error": "Forbidden Origin"}, status=HTTPStatus.FORBIDDEN)

        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/") or "/" if parsed.path.startswith("/api/") else parsed.path
        qs = parse_qs(parsed.query)

        try:
            if path == "/api/workspaces":
                raw_id = qs.get("id", [None])[0]
                if not raw_id:
                    return self._send_json({"error": "Missing id parameter"}, status=HTTPStatus.BAD_REQUEST)
                ws_id = int(raw_id)
                ok = delete_workspace(ws_id)
                return self._send_json({"success": ok, "id": ws_id})

            elif path == "/api/drawings":
                drawing_id = qs.get("id", [None])[0]
                symbol = qs.get("symbol", [None])[0]
                if not drawing_id and not symbol:
                    return self._send_json({"error": "Missing id or symbol parameter"}, status=HTTPStatus.BAD_REQUEST)
                if symbol:
                    symbol = normalize_symbol(symbol)
                    if not is_valid_symbol(symbol):
                        return self._send_json({"error": "Invalid symbol format"}, status=HTTPStatus.BAD_REQUEST)
                deleted = delete_drawing(drawing_id=drawing_id, symbol=symbol)
                return self._send_json({"deleted": deleted})

            elif path == "/api/trades":
                raw_id = qs.get("id", [None])[0]
                if not raw_id:
                    return self._send_json({"error": "Missing id parameter"}, status=HTTPStatus.BAD_REQUEST)
                trade_id = int(raw_id)
                ok = delete_paper_trade(trade_id)
                return self._send_json({"success": ok, "id": trade_id})

            elif path == "/api/scripts":
                raw_id = qs.get("id", [None])[0]
                if not raw_id:
                    return self._send_json({"error": "Missing id parameter"}, status=HTTPStatus.BAD_REQUEST)
                script_id = int(raw_id)
                ok = delete_custom_script(script_id)
                return self._send_json({"success": ok})

            elif path == "/api/alerts":
                raw_id = qs.get("id", [None])[0]
                if not raw_id:
                    return self._send_json({"error": "Missing id parameter"}, status=HTTPStatus.BAD_REQUEST)
                alert_id = int(raw_id)
                ok = delete_alert(alert_id)
                return self._send_json({"success": ok})

            elif path == "/api/watchlist":
                symbol = normalize_symbol(qs.get("symbol", [""])[0])
                if not is_valid_symbol(symbol):
                    return self._send_json({"error": "Invalid symbol format"}, status=HTTPStatus.BAD_REQUEST)
                ok = remove_watchlist_symbol(symbol)
                return self._send_json({"success": ok})

            return self._send_json({"error": "Not Found"}, status=HTTPStatus.NOT_FOUND)

        except (ValueError, TypeError) as e:
            return self._send_json({"error": str(e)}, status=HTTPStatus.BAD_REQUEST)
        except Exception as e:
            logger.error(f"Error handling DELETE {path}: {e}", exc_info=True)
            return self._send_json({"error": str(e)}, status=HTTPStatus.INTERNAL_SERVER_ERROR)


def run_server(port=PORT):
    init_db()
    os.makedirs(WEB_DIR, exist_ok=True)
    server_address = ("127.0.0.1", port)
    httpd = ThreadedHTTPServer(server_address, StudioRequestHandler)

    def _handle_sigterm(signum, frame):
        threading.Thread(target=httpd.shutdown, daemon=True).start()

    try:
        signal.signal(signal.SIGTERM, _handle_sigterm)
    except Exception:
        pass

    print("\n=======================================================")
    print(f"🚀 OmniChart Studio Server Running on http://127.0.0.1:{port}")
    print("100% Private & Local TradingView Analogue")
    print("Zero Cloud / Zero Auth Required")
    print("=======================================================\n")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server gracefully...")
    finally:
        httpd.server_close()


if __name__ == "__main__":
    run_server()
