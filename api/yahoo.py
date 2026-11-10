"""
Vercel Serverless Function: Yahoo Finance Proxy
Handles:
1. /api/yahoo?symbol=AAPL&interval=1d&range=6mo -> {"candles": [[t, o, h, l, c, v], ...], "meta": {...}}
2. /api/yahoo?quote=AAPL,QQQ,NVDA,... -> [{"symbol": "AAPL", "price": 224.5, "changePercent": 1.2}, ...]
Zero external dependencies (Python stdlib urllib only).
"""

import json
import re
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request
import threading
from datetime import datetime, timezone
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler
from urllib.parse import parse_qs, urlparse

SYMBOL_REGEX = re.compile(r"^[A-Z0-9._=\-^]{1,20}$")
ALLOWED_RANGES = {"1d", "5d", "1mo", "3mo", "6mo", "1y", "2y", "5y", "10y", "ytd", "max"}

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    "Accept": "*/*",
    "Accept-Language": "en-US,en;q=0.9"
}

_CACHE_LOCK = threading.Lock()
_CACHE = {}
_CACHE_TTL = 10.0  # seconds

def _normalize_interval(interval: str) -> str:
    raw = (interval or "1d").strip()
    if raw == "1M" or raw.lower() in ("1mo", "1month", "month"):
        return "1M"
    if raw == "3M" or raw.lower() in ("3mo", "3month"):
        return "3M"
    if raw == "6M" or raw.lower() in ("6mo", "6month"):
        return "6M"
    if raw in ("1y", "1Y") or raw.lower() in ("1yr", "1year", "year"):
        return "1Y"
    return raw.lower()


YAHOO_INTERVAL_MAP = {
    "1m": ("1m", "5d"),
    "3m": ("1m", "5d"),
    "5m": ("5m", "1mo"),
    "15m": ("15m", "1mo"),
    "30m": ("30m", "1mo"),
    "45m": ("15m", "1mo"),
    "1h": ("60m", "6mo"),
    "2h": ("60m", "6mo"),
    "3h": ("60m", "6mo"),
    "4h": ("60m", "1y"),
    "6h": ("60m", "2y"),
    "12h": ("60m", "2y"),
    "1d": ("1d", "2y"),
    "3d": ("1d", "5y"),
    "5d": ("1d", "5y"),
    "1w": ("1wk", "5y"),
    "1W": ("1wk", "5y"),
    "2w": ("1wk", "10y"),
    "2W": ("1wk", "10y"),
    "1M": ("1mo", "10y"),
    "3M": ("1mo", "max"),
    "6M": ("1mo", "max"),
    "1y": ("1mo", "max"),
    "1Y": ("1mo", "max"),
}


_CACHED_SSL_CTX = None


def _get_ssl_context():
    global _CACHED_SSL_CTX
    if _CACHED_SSL_CTX is not None:
        return _CACHED_SSL_CTX
    try:
        import certifi
        _CACHED_SSL_CTX = ssl.create_default_context(cafile=certifi.where())
    except Exception:
        _CACHED_SSL_CTX = ssl.create_default_context()
    return _CACHED_SSL_CTX


def _yf_bucket_key(ts: int, tf: str):
    dt = datetime.fromtimestamp(int(ts), tz=timezone.utc)
    low_tf = tf.lower()
    if low_tf == "3m":
        return f"{dt.strftime('%Y-%m-%d_%H')}_{dt.minute // 3}"
    if low_tf == "45m":
        return (int(ts) // 2700) * 2700
    if low_tf in ("2h", "3h", "4h", "6h", "12h"):
        hrs = int(low_tf[:-1])
        return f"{dt.strftime('%Y-%m-%d')}_{dt.hour // hrs}"
    if low_tf == "3d":
        return int(ts) // (3 * 86400)
    if low_tf == "5d":
        return int(ts) // (5 * 86400)
    if low_tf == "2w":
        return int(ts) // (14 * 86400)
    if tf == "3M":
        return f"{dt.year}-Q{(dt.month - 1) // 3}"
    if tf == "6M":
        return f"{dt.year}-H{(dt.month - 1) // 6}"
    if low_tf == "1y":
        return f"{dt.year}"
    return None


_YF_MIN_AVG_STEP = {
    "3m": 160, "45m": 2500, "2h": 6500, "3h": 10000, "4h": 13000,
    "6h": 20000, "12h": 40000, "3d": 200000, "3D": 200000,
    "5d": 350000, "5D": 350000, "2w": 1000000, "2W": 1000000,
    "3M": 6000000, "6M": 13000000, "1y": 28000000, "1Y": 28000000,
}


def aggregate_yahoo_candles(candles: list, interval: str) -> list:
    if not candles or len(candles) < 2:
        return candles

    raw_int = (interval or "").strip()
    min_step = _YF_MIN_AVG_STEP.get(raw_int)
    if min_step is None:
        return candles

    avg_step = (candles[-1][0] - candles[0][0]) / (len(candles) - 1)
    if avg_step >= min_step:
        return candles
    if raw_int in ("3d", "3D") and (candles[1][0] - candles[0][0]) >= 170000:
        return candles

    groups = {}
    order = []
    for c in candles:
        key = _yf_bucket_key(c[0], raw_int)
        if key is None:
            return candles
        if key not in groups:
            groups[key] = []
            order.append(key)
        groups[key].append(c)

    agg = []
    for key in order:
        chunk = groups[key]
        bar_time = key if (raw_int.lower() == "45m" and isinstance(key, int)) else chunk[0][0]
        agg.append([
            bar_time,
            chunk[0][1],
            max(x[2] for x in chunk),
            min(x[3] for x in chunk),
            chunk[-1][4],
            round(sum(x[5] for x in chunk), 2)
        ])
    return agg


def _fetch_yahoo_chart(symbol: str, interval: str = "1d", range_param: str = None) -> dict:
    sym = symbol.upper().strip()
    norm_int = _normalize_interval(interval)
    yf_int, default_range = YAHOO_INTERVAL_MAP.get(norm_int, ("1d", "2y"))
    yf_range = range_param.strip() if range_param else default_range

    cache_key = f"{sym}:{yf_int}:{yf_range}"
    with _CACHE_LOCK:
        cached = _CACHE.get(cache_key)
        if cached and (time.time() - cached["ts"]) < _CACHE_TTL:
            return cached["data"]

    urls = [
        f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}?interval={yf_int}&range={yf_range}&includePrePost=false",
        f"https://query2.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}?interval={yf_int}&range={yf_range}&includePrePost=false"
    ]

    last_err = None
    for u in urls:
        try:
            req = urllib.request.Request(u, headers=HEADERS)
            with urllib.request.urlopen(req, timeout=6.0, context=_get_ssl_context()) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                with _CACHE_LOCK:
                    if len(_CACHE) > 512:
                        for k in list(_CACHE.keys())[:100]:
                            _CACHE.pop(k, None)
                    _CACHE[cache_key] = {"ts": time.time(), "data": data}
                return data
        except Exception as e:
            last_err = e

    if cached:
        return cached["data"]
    raise last_err or ValueError(f"Failed to fetch Yahoo chart for {sym}")


def get_klines_data(symbol: str, interval: str = "1d", range_param: str = None) -> dict:
    data = _fetch_yahoo_chart(symbol, interval, range_param)
    res_list = data.get("chart", {}).get("result") or []
    if not res_list:
        error_msg = data.get("chart", {}).get("error", {}).get("description") or f"No data for symbol {symbol}"
        raise ValueError(error_msg)

    res = res_list[0]
    meta = res.get("meta") or {}
    timestamps = res.get("timestamp") or []
    quote_obj = ((res.get("indicators") or {}).get("quote") or [{}])[0]
    opens = quote_obj.get("open") or []
    highs = quote_obj.get("high") or []
    lows = quote_obj.get("low") or []
    closes = quote_obj.get("close") or []
    volumes = quote_obj.get("volume") or []

    candles = []
    for i, ts in enumerate(timestamps):
        o = opens[i] if i < len(opens) else None
        h = highs[i] if i < len(highs) else None
        l = lows[i] if i < len(lows) else None
        c = closes[i] if i < len(closes) else None
        v = volumes[i] if i < len(volumes) and volumes[i] is not None else 0.0
        if None in (o, h, l, c):
            continue
        candles.append([
            int(ts),
            round(float(o), 6),
            round(float(h), 6),
            round(float(l), 6),
            round(float(c), 6),
            round(float(v), 2)
        ])

    # Filter trailing flat 0-volume synthetic doji artifacts (from pre/post market Yahoo queries)
    if len(candles) > 1 and candles[-1][5] == 0.0 and candles[-1][1] == candles[-1][2] == candles[-1][3] == candles[-1][4]:
        candles.pop()

    # Aggregate candles for intervals that require grouping (4h, 3d, 5d, 2w, 3M, 6M, 1Y)
    candles = aggregate_yahoo_candles(candles, _normalize_interval(interval))

    return {
        "candles": candles,
        "meta": meta
    }


def get_single_quote(symbol: str) -> dict:
    sym = symbol.upper().strip()
    try:
        data = _fetch_yahoo_chart(sym, interval="1d", range_param="1d")
        res_list = data.get("chart", {}).get("result") or []
        if not res_list:
            return {"symbol": sym, "price": None, "changePercent": None}
        meta = res_list[0].get("meta") or {}
        price = meta.get("regularMarketPrice")
        prev = meta.get("chartPreviousClose") or meta.get("previousClose")
        if price is None:
            quote_obj = ((res_list[0].get("indicators") or {}).get("quote") or [{}])[0]
            closes = quote_obj.get("close") or []
            price = closes[-1] if closes else None
        if price is None:
            return {"symbol": sym, "price": None, "changePercent": None}
        p = round(float(price), 4)
        chg = 0.0
        if prev and float(prev) > 0:
            chg = round(((p - float(prev)) / float(prev) * 100.0), 2)
        return {"symbol": sym, "price": p, "changePercent": chg}
    except Exception:
        return {"symbol": sym, "price": None, "changePercent": None}


def get_quotes_batch(symbols: list) -> list:
    if not symbols:
        return []
    with ThreadPoolExecutor(max_workers=min(8, len(symbols))) as executor:
        results = list(executor.map(get_single_quote, symbols))
    return results


class handler(BaseHTTPRequestHandler):
    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        qs = parse_qs(parsed.query)

        try:
            if "quote" in qs:
                raw_quote = qs.get("quote", [""])[0]
                symbols = [s.strip().upper() for s in raw_quote.split(",") if s.strip()]
                if not symbols or len(symbols) > 50 or not all(SYMBOL_REGEX.match(s) for s in symbols):
                    return self._send_json({"error": "Invalid symbols in quote parameter"}, 400)
                results = get_quotes_batch(symbols)
                return self._send_json(results, 200)

            symbol = qs.get("symbol", [None])[0]
            if symbol:
                symbol = symbol.strip().upper()
                if not SYMBOL_REGEX.match(symbol):
                    return self._send_json({"error": "Invalid symbol format"}, 400)
                interval = qs.get("interval", ["1d"])[0]
                range_param = qs.get("range", [None])[0]
                if range_param and range_param.strip().lower() not in ALLOWED_RANGES:
                    return self._send_json({"error": "Invalid range parameter"}, 400)
                data = get_klines_data(symbol, interval=interval, range_param=range_param)
                return self._send_json(data, 200)

            return self._send_json({"error": "Missing symbol or quote query parameter"}, 400)

        except Exception as e:
            return self._send_json({"error": str(e)}, 502)

    def _send_json(self, data, status=200):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format, *args):
        pass


# WSGI support for environments that invoke a WSGI callable
def app(environ, start_response):
    path = environ.get("PATH_INFO", "")
    query = environ.get("QUERY_STRING", "")
    method = environ.get("REQUEST_METHOD", "GET")

    headers = [
        ("Content-Type", "application/json; charset=utf-8"),
        ("Access-Control-Allow-Origin", "*"),
        ("Access-Control-Allow-Methods", "GET, OPTIONS"),
        ("Access-Control-Allow-Headers", "Content-Type, Authorization")
    ]

    if method == "OPTIONS":
        start_response("200 OK", headers)
        return [b""]

    qs = parse_qs(query)
    try:
        if "quote" in qs:
            raw_quote = qs.get("quote", [""])[0]
            symbols = [s.strip().upper() for s in raw_quote.split(",") if s.strip()]
            if not symbols or len(symbols) > 50 or not all(SYMBOL_REGEX.match(s) for s in symbols):
                err = json.dumps({"error": "Invalid symbols in quote parameter"}).encode("utf-8")
                headers.append(("Content-Length", str(len(err))))
                start_response("400 Bad Request", headers)
                return [err]
            results = get_quotes_batch(symbols)
            body = json.dumps(results, ensure_ascii=False).encode("utf-8")
            headers.append(("Content-Length", str(len(body))))
            start_response("200 OK", headers)
            return [body]

        symbol = qs.get("symbol", [None])[0]
        if symbol:
            symbol = symbol.strip().upper()
            if not SYMBOL_REGEX.match(symbol):
                err = json.dumps({"error": "Invalid symbol format"}).encode("utf-8")
                headers.append(("Content-Length", str(len(err))))
                start_response("400 Bad Request", headers)
                return [err]
            interval = qs.get("interval", ["1d"])[0]
            range_param = qs.get("range", [None])[0]
            if range_param and range_param.strip().lower() not in ALLOWED_RANGES:
                err = json.dumps({"error": "Invalid range parameter"}).encode("utf-8")
                headers.append(("Content-Length", str(len(err))))
                start_response("400 Bad Request", headers)
                return [err]
            data = get_klines_data(symbol, interval=interval, range_param=range_param)
            body = json.dumps(data, ensure_ascii=False).encode("utf-8")
            headers.append(("Content-Length", str(len(body))))
            start_response("200 OK", headers)
            return [body]

        err = json.dumps({"error": "Missing symbol or quote query parameter"}).encode("utf-8")
        headers.append(("Content-Length", str(len(err))))
        start_response("400 Bad Request", headers)
        return [err]

    except Exception as e:
        err = json.dumps({"error": str(e)}).encode("utf-8")
        headers.append(("Content-Length", str(len(err))))
        start_response("502 Bad Gateway", headers)
        return [err]
