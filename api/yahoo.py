"""
Vercel Serverless Function: Yahoo Finance Proxy
Handles:
1. /api/yahoo?symbol=AAPL&interval=1d&range=6mo[&period2=1700000000] -> {"candles": [[t, o, h, l, c, v], ...], "meta": {...}}
2. /api/yahoo?quote=AAPL,QQQ,NVDA,... -> [{"symbol": "AAPL", "price": 224.5, "changePercent": 1.2, ...}, ...]
Zero external dependencies (Python stdlib urllib only).
"""

import json
import re
import time
import urllib.parse
import urllib.request
import threading
from datetime import datetime, timezone
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import parse_qs

from api._common import (
    _get_ssl_context,
    build_cors_headers,
    wsgi_json_response,
    wsgi_method_not_allowed,
    wsgi_options_response,
)

SYMBOL_REGEX = re.compile(r"^[A-Z0-9._=\-^]{1,20}$")
ALLOWED_RANGES = {"1d", "5d", "1mo", "3mo", "6mo", "1y", "2y", "5y", "10y", "ytd", "max"}

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    "Accept": "*/*",
    "Accept-Language": "en-US,en;q=0.9",
}

_CACHE_LOCK = threading.Lock()
_CACHE = {}
_CACHE_TTL = 10.0  # seconds


def _normalize_interval(interval: str) -> str:
    raw = (interval or "1d").strip()
    low = raw.lower()
    if raw == "1M" or low in ("1mo", "1month", "month"):
        return "1M"
    if raw == "3M" or low in ("3mo", "3month"):
        return "3M"
    if raw == "6M" or low in ("6mo", "6month"):
        return "6M"
    if raw in ("1y", "1Y") or low in ("1yr", "1year", "year"):
        return "1Y"
    if raw == "1W":
        return "1W"
    if raw == "2W":
        return "2W"
    if raw == "3D":
        return "3D"
    if raw == "5D":
        return "5D"
    return low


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
    "3D": ("1d", "5y"),
    "5d": ("1d", "5y"),
    "5D": ("1d", "5y"),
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

_RANGE_LOOKBACK_SEC = {
    "1d": 86400,
    "5d": 5 * 86400,
    "1mo": 30 * 86400,
    "3mo": 90 * 86400,
    "6mo": 180 * 86400,
    "1y": 365 * 86400,
    "2y": 730 * 86400,
    "5y": 5 * 365 * 86400,
    "10y": 10 * 365 * 86400,
    "max": 30 * 365 * 86400,
}


def _yf_bucket_key(ts: int, tf: str):
    t_int = int(ts)
    dt = datetime.fromtimestamp(t_int, tz=timezone.utc)
    low_tf = tf.lower()
    if tf == "1M":
        return f"{dt.year}-{dt.month:02d}"
    if tf == "3M":
        return f"{dt.year}-Q{(dt.month - 1) // 3}"
    if tf == "6M":
        return f"{dt.year}-H{(dt.month - 1) // 6}"
    if low_tf == "1y":
        return f"{dt.year}"
    if low_tf == "3m":
        return f"{dt.strftime('%Y-%m-%d_%H')}_{dt.minute // 3}"
    if low_tf == "30m":
        return (t_int // 1800) * 1800
    if low_tf == "45m":
        return (t_int // 2700) * 2700
    if low_tf in ("2h", "3h", "4h", "6h", "12h"):
        hrs = int(low_tf[:-1])
        return f"{dt.strftime('%Y-%m-%d')}_{dt.hour // hrs}"
    if low_tf == "3d":
        return t_int // (3 * 86400)
    if low_tf == "5d":
        return t_int // (5 * 86400)
    if low_tf == "1w":
        iso_y, iso_w, _ = dt.isocalendar()
        return f"{iso_y}-W{iso_w:02d}"
    if low_tf == "2w":
        # 1970-01-05 (Monday) is 4 * 86400; align 14-day windows to Monday 00:00 UTC
        return max(0, t_int - 4 * 86400) // (14 * 86400)
    return None


_YF_MIN_AVG_STEP = {
    "3m": 160, "30m": 1600, "45m": 2500, "2h": 6500, "3h": 10000, "4h": 13000,
    "6h": 20000, "12h": 40000, "3d": 200000, "3D": 200000,
    "5d": 350000, "5D": 350000, "1w": 500000, "1W": 500000,
    "2w": 1000000, "2W": 1000000, "1M": 2200000,
    "3M": 6000000, "6M": 13000000, "1y": 28000000, "1Y": 28000000,
}


def estimate_base_step(candles: list) -> float:
    """Estimate typical trading-bar spacing, ignoring overnight/weekend market gaps."""
    if not candles or len(candles) < 2:
        return 0.0
    deltas = []
    for i in range(len(candles) - 1):
        t1 = candles[i][0] if isinstance(candles[i], (list, tuple)) else candles[i]["time"]
        t2 = candles[i + 1][0] if isinstance(candles[i + 1], (list, tuple)) else candles[i + 1]["time"]
        d = t2 - t1
        if d > 0:
            deltas.append(d)
    if not deltas:
        return 0.0
    min_delta = min(deltas)
    # Keep intra-session steps (allow up to 4x min_delta so 30m/60m mixed equity opens stay included)
    session_deltas = sorted(d for d in deltas if d <= min_delta * 4)
    if not session_deltas:
        return float(min_delta)
    return float(session_deltas[len(session_deltas) // 2])


def aggregate_yahoo_candles(candles: list, interval: str) -> list:
    if not candles or len(candles) < 2:
        return candles

    raw_int = _normalize_interval(interval)
    min_step = _YF_MIN_AVG_STEP.get(raw_int)
    if min_step is None:
        return candles

    base_step = estimate_base_step(candles)
    if base_step >= min_step:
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
        bar_time = key if (raw_int.lower() in ("30m", "45m") and isinstance(key, int)) else chunk[0][0]
        agg.append([
            bar_time,
            chunk[0][1],
            max(x[2] for x in chunk),
            min(x[3] for x in chunk),
            chunk[-1][4],
            round(sum(x[5] for x in chunk), 2),
        ])
    return agg


def _fetch_yahoo_chart(
    symbol: str,
    interval: str = "1d",
    range_param: str = None,
    period2: int = None,
) -> dict:
    sym = symbol.upper().strip()
    norm_int = _normalize_interval(interval)
    yf_int, default_range = YAHOO_INTERVAL_MAP.get(norm_int, ("1d", "2y"))
    yf_range = range_param.strip().lower() if range_param else default_range

    p2 = int(period2) if period2 and int(period2) > 0 else None
    cache_key = f"{sym}:{yf_int}:{yf_range}:{p2 or ''}"
    with _CACHE_LOCK:
        cached = _CACHE.get(cache_key)
        if cached and (time.time() - cached["ts"]) < _CACHE_TTL:
            return cached["data"]

    if p2 is not None:
        lookback = _RANGE_LOOKBACK_SEC.get(yf_range, 180 * 86400)
        if yf_int == "1m":
            lookback = min(lookback, 7 * 86400)
        elif yf_int in ("5m", "15m", "30m"):
            lookback = min(lookback, 55 * 86400)
        elif yf_int == "60m":
            lookback = min(lookback, 700 * 86400)
        p1 = max(0, p2 - lookback)
        query_str = f"interval={yf_int}&period1={p1}&period2={p2}&includePrePost=false"
    else:
        query_str = f"interval={yf_int}&range={yf_range}&includePrePost=false"

    encoded_sym = urllib.parse.quote(sym)
    urls = [
        f"https://query1.finance.yahoo.com/v8/finance/chart/{encoded_sym}?{query_str}",
        f"https://query2.finance.yahoo.com/v8/finance/chart/{encoded_sym}?{query_str}",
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


def get_klines_data(
    symbol: str,
    interval: str = "1d",
    range_param: str = None,
    period2: int = None,
) -> dict:
    try:
        data = _fetch_yahoo_chart(symbol, interval, range_param, period2=period2)
    except Exception:
        if period2 is not None:
            return {"candles": [], "meta": {}}
        raise

    chart_obj = data.get("chart") or {}
    res_list = chart_obj.get("result") or []
    if not res_list:
        if period2 is not None:
            return {"candles": [], "meta": {}}
        error_msg = (chart_obj.get("error") or {}).get("description") or f"No data for symbol {symbol}"
        raise ValueError(error_msg)

    res = res_list[0]
    meta = res.get("meta") or {}
    timestamps = res.get("timestamp") or []
    quote_obj = ((res.get("indicators") or {}).get("quote") or [{}])[0] or {}
    opens = quote_obj.get("open") or []
    highs = quote_obj.get("high") or []
    lows = quote_obj.get("low") or []
    closes = quote_obj.get("close") or []
    volumes = quote_obj.get("volume") or []

    candles = []
    for i, ts in enumerate(timestamps):
        if ts is None:
            continue
        t_sec = int(ts)
        if period2 is not None and t_sec >= int(period2):
            continue
        o = opens[i] if i < len(opens) else None
        h = highs[i] if i < len(highs) else None
        l = lows[i] if i < len(lows) else None
        c = closes[i] if i < len(closes) else None
        v = volumes[i] if i < len(volumes) and volumes[i] is not None else 0.0
        if None in (o, h, l, c):
            continue
        candles.append([
            t_sec,
            round(float(o), 6),
            round(float(h), 6),
            round(float(l), 6),
            round(float(c), 6),
            round(float(v), 2),
        ])

    # Filter trailing flat 0-volume synthetic doji artifacts (from pre/post market Yahoo queries)
    if len(candles) > 1 and candles[-1][5] == 0.0 and candles[-1][1] == candles[-1][2] == candles[-1][3] == candles[-1][4]:
        candles.pop()

    # Aggregate candles for intervals that require grouping
    candles = aggregate_yahoo_candles(candles, _normalize_interval(interval))

    return {
        "candles": candles,
        "meta": meta,
    }


def _safe_float(val, digits=4):
    if val is None:
        return None
    try:
        f = float(val)
        return round(f, digits) if f == f else None
    except (TypeError, ValueError):
        return None


def get_single_quote(symbol: str) -> dict:
    sym = symbol.upper().strip()
    empty = {"symbol": sym, "price": None, "changePercent": None, "high24h": None, "low24h": None, "volume24h": None}
    try:
        data = _fetch_yahoo_chart(sym, interval="1d", range_param="1d")
        res_list = (data.get("chart") or {}).get("result") or []
        if not res_list:
            return empty
        meta = res_list[0].get("meta") or {}
        price = meta.get("regularMarketPrice")
        prev = meta.get("chartPreviousClose") or meta.get("previousClose")
        if price is None:
            quote_obj = ((res_list[0].get("indicators") or {}).get("quote") or [{}])[0] or {}
            valid_closes = [c for c in (quote_obj.get("close") or []) if c is not None]
            price = valid_closes[-1] if valid_closes else None
        if price is None:
            return empty
        p = round(float(price), 4)
        chg = 0.0
        if prev and float(prev) > 0:
            chg = round(((p - float(prev)) / float(prev) * 100.0), 2)
        return {
            "symbol": sym,
            "price": p,
            "changePercent": chg,
            "high24h": _safe_float(meta.get("regularMarketDayHigh"), 4),
            "low24h": _safe_float(meta.get("regularMarketDayLow"), 4),
            "volume24h": _safe_float(meta.get("regularMarketVolume"), 2),
        }
    except Exception:
        return empty


def get_quotes_batch(symbols: list) -> list:
    if not symbols:
        return []
    with ThreadPoolExecutor(max_workers=min(16, len(symbols))) as executor:
        results = list(executor.map(get_single_quote, symbols))
    return results


def app(environ, start_response):
    query = environ.get("QUERY_STRING", "")
    method = environ.get("REQUEST_METHOD", "GET").upper()
    cors_headers = build_cors_headers(environ, "GET, HEAD, OPTIONS")

    if method == "OPTIONS":
        return wsgi_options_response(start_response, cors_headers)

    if method not in ("GET", "HEAD"):
        return wsgi_method_not_allowed(start_response, "GET, HEAD, OPTIONS", cors_headers)

    qs = parse_qs(query)
    try:
        if "quote" in qs:
            raw_quote = qs.get("quote", [""])[0]
            symbols = [s.strip().upper() for s in raw_quote.split(",") if s.strip()]
            if not symbols or len(symbols) > 150 or not all(SYMBOL_REGEX.match(s) for s in symbols):
                return wsgi_json_response(
                    start_response,
                    400,
                    {"error": "Invalid symbols in quote parameter"},
                    cors_headers=cors_headers,
                    extra_headers=[("Cache-Control", "no-store")],
                )
            results = get_quotes_batch(symbols)
            return wsgi_json_response(
                start_response,
                200,
                results if method == "GET" else b"",
                cors_headers=cors_headers,
                extra_headers=[("Cache-Control", "public, s-maxage=10, stale-while-revalidate=30")],
            )

        symbol = qs.get("symbol", [None])[0]
        if symbol:
            symbol = symbol.strip().upper()
            if not SYMBOL_REGEX.match(symbol):
                return wsgi_json_response(
                    start_response,
                    400,
                    {"error": "Invalid symbol format"},
                    cors_headers=cors_headers,
                    extra_headers=[("Cache-Control", "no-store")],
                )
            interval = qs.get("interval", ["1d"])[0]
            range_param = qs.get("range", [None])[0]
            if range_param and range_param.strip().lower() not in ALLOWED_RANGES:
                return wsgi_json_response(
                    start_response,
                    400,
                    {"error": "Invalid range parameter"},
                    cors_headers=cors_headers,
                    extra_headers=[("Cache-Control", "no-store")],
                )
            raw_p2 = qs.get("period2", [None])[0]
            period2 = None
            if raw_p2 is not None and raw_p2.strip() != "":
                try:
                    period2 = int(raw_p2)
                    if period2 <= 0:
                        raise ValueError("period2 must be positive")
                except (TypeError, ValueError):
                    return wsgi_json_response(
                        start_response,
                        400,
                        {"error": "Invalid period2 parameter"},
                        cors_headers=cors_headers,
                        extra_headers=[("Cache-Control", "no-store")],
                    )
            data = get_klines_data(symbol, interval=interval, range_param=range_param, period2=period2)
            return wsgi_json_response(
                start_response,
                200,
                data if method == "GET" else b"",
                cors_headers=cors_headers,
                extra_headers=[("Cache-Control", "public, s-maxage=10, stale-while-revalidate=30")],
            )

        return wsgi_json_response(
            start_response,
            400,
            {"error": "Missing symbol or quote query parameter"},
            cors_headers=cors_headers,
            extra_headers=[("Cache-Control", "no-store")],
        )

    except Exception as e:
        return wsgi_json_response(
            start_response,
            502,
            {"error": str(e)},
            cors_headers=cors_headers,
            extra_headers=[("Cache-Control", "no-store")],
        )
