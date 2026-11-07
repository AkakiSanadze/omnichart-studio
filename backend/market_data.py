"""
OmniChart Studio - Multi-Asset Market Data Engine
Supports:
1. Crypto Spot & Perps (Binance + Bybit fallback)
2. Stocks, ETFs, Forex & Commodities (Yahoo Finance v8 chart endpoint)
3. Custom CSV / JSON OHLCV Datasets stored in SQLite
4. Orderbook Depth & Liquidity Walls detection for canvas overlay
"""

import csv
import io
import json
import math
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
import threading
from concurrent.futures import ThreadPoolExecutor
from backend.database import get_custom_dataset, get_watchlist

USER_AGENT = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36"
)

_CACHE_LOCK = threading.Lock()
_CACHE = {}
_CACHE_TTL = {
    "klines": 4.0,
    "orderbook": 3.0,
    "tickers": 5.0
}

_CACHED_SSL_CTX = None

def _get_ssl_context():
    global _CACHED_SSL_CTX
    if _CACHED_SSL_CTX is not None:
        return _CACHED_SSL_CTX
    try:
        import certifi
        _CACHED_SSL_CTX = ssl.create_default_context(cafile=certifi.where())
        return _CACHED_SSL_CTX
    except Exception:
        pass
    try:
        _CACHED_SSL_CTX = ssl.create_default_context()
        return _CACHED_SSL_CTX
    except Exception:
        pass
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    _CACHED_SSL_CTX = ctx
    return _CACHED_SSL_CTX


def _http_get_json(url: str, timeout: float = 6.0):
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout, context=_get_ssl_context()) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _cache_get(key: str, ttl: float):
    with _CACHE_LOCK:
        item = _CACHE.get(key)
        if not item:
            return None
        if time.time() - item["ts"] <= ttl:
            return item["data"]
        return None


def _cache_set(key: str, data):
    with _CACHE_LOCK:
        if len(_CACHE) > 512:
            now = time.time()
            expired = [k for k, v in _CACHE.items() if now - v.get("ts", 0) > 60.0]
            for k in expired:
                _CACHE.pop(k, None)
            if len(_CACHE) > 512:
                for k in list(_CACHE.keys())[:100]:
                    _CACHE.pop(k, None)
        _CACHE[key] = {"ts": time.time(), "data": data}
        return data


KNOWN_DEX_TOKENS = {
    "DIEMUSDT": {
        "coingecko_id": "diem",
        "symbol": "DIEMUSDT",
        "display_name": "Diem / USD",
        "network": "base",
        "pool_address": "0xf69cd40bc4c661d0dbabb3d74b4f2a228ad63270",
        "token_address": "0xf4d97f2da56e8c3098f3a8d538db630a2606a024",
        "source": "GECKOTERMINAL"
    },
    "VVVUSDT": {
        "coingecko_id": "venice-token",
        "symbol": "VVVUSDT",
        "display_name": "Venice Token / USDT",
        "network": "base",
        "pool_address": "0xdebaebe5b2729f7d62072b2ea40472d78d2c1626",
        "token_address": "0xacfe6019ed1a7dc6f7b508c02d1b04ec88cc21bf",
        "source": "BYBIT"
    }
}

SYMBOL_ALIASES = {
    "VVV": "VVVUSDT",
    "VENICE": "VVVUSDT",
    "DIEM": "DIEMUSDT",
    "DIEMUSD": "DIEMUSDT",
    "ATOM": "ATOMUSDT",
}

NON_BINANCE_CRYPTOS = {"VVVUSDT", "VVV", "VENICE", "DIEMUSDT", "DIEM", "DIEMUSD"}


def is_crypto_symbol(symbol: str) -> bool:
    sym = symbol.upper().strip()
    if sym.endswith(("USDT", "USDC", "BUSD", "BTC", "FDUSD")):
        return True
    if sym in ("BTC", "ETH", "SOL", "BNB", "XRP", "DOGE", "ADA", "AVAX", "LINK", "SUI", "ATOM", "VVV", "DIEM", "VENICE"):
        return True
    if sym in SYMBOL_ALIASES or sym in KNOWN_DEX_TOKENS:
        return True
    return False


# --- 1. Klines / OHLCV Fetcher ---

BINANCE_INTERVALS = {
    "1m": "1m", "3m": "3m", "5m": "5m", "15m": "15m", "30m": "30m", "45m": "15m",
    "1h": "1h", "2h": "2h", "3h": "1h", "4h": "4h", "6h": "6h", "12h": "12h",
    "1d": "1d", "1D": "1d", "3d": "3d", "3D": "3d", "5d": "1d", "5D": "1d",
    "1w": "1w", "1W": "1w", "2w": "1w", "2W": "1w",
    "1M": "1M", "3M": "1M", "6M": "1M", "1y": "1M", "1Y": "1M"
}

BYBIT_INTERVALS = {
    "1m": "1", "3m": "3", "5m": "5", "15m": "15", "30m": "30", "45m": "15",
    "1h": "60", "2h": "120", "3h": "60", "4h": "240", "6h": "360", "12h": "720",
    "1d": "D", "1D": "D", "3d": "D", "3D": "D", "5d": "D", "5D": "D",
    "1w": "W", "1W": "W", "2w": "W", "2W": "W",
    "1M": "M", "3M": "M", "6M": "M", "1y": "M", "1Y": "M"
}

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
    "1D": ("1d", "2y"),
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
    "1Y": ("1mo", "max")
}


def aggregate_candles(candles: list, interval: str) -> list:
    if not candles:
        return candles

    tf = interval.strip()
    avg_step = (candles[-1]["time"] - candles[0]["time"]) / (len(candles) - 1) if len(candles) > 1 else 0

    # 3m from 1m bars
    if tf == "3m" and len(candles) > 1:
        if avg_step >= 160:  # Already 3m bars
            return candles
        groups = {}
        for c in candles:
            dt = datetime.fromtimestamp(c["time"], tz=timezone.utc)
            date_hour = dt.strftime("%Y-%m-%d_%H")
            slot = dt.minute // 3
            key = f"{date_hour}_{slot}"
            if key not in groups:
                groups[key] = []
            groups[key].append(c)
        agg = []
        for chunk in groups.values():
            agg.append({
                "time": chunk[0]["time"],
                "open": chunk[0]["open"],
                "high": max(x["high"] for x in chunk),
                "low": min(x["low"] for x in chunk),
                "close": chunk[-1]["close"],
                "volume": round(sum(x.get("volume", 0) for x in chunk), 2)
            })
        return agg

    # 45m from 15m bars
    if tf.lower() == "45m" and len(candles) > 1:
        if avg_step >= 2500:  # Already 45m bars
            return candles
        groups = {}
        order = []
        for c in candles:
            slot_ts = (int(c["time"]) // 2700) * 2700
            if slot_ts not in groups:
                groups[slot_ts] = []
                order.append(slot_ts)
            groups[slot_ts].append(c)
        agg = []
        for slot_ts in order:
            chunk = groups[slot_ts]
            agg.append({
                "time": slot_ts,
                "open": chunk[0]["open"],
                "high": max(x["high"] for x in chunk),
                "low": min(x["low"] for x in chunk),
                "close": chunk[-1]["close"],
                "volume": round(sum(x.get("volume", 0) for x in chunk), 2)
            })
        return agg

    # 2h from 1h bars
    if tf.lower() == "2h" and len(candles) > 1:
        if avg_step >= 6500:  # Already 2h bars
            return candles
        groups = {}
        for c in candles:
            dt = datetime.fromtimestamp(c["time"], tz=timezone.utc)
            date_key = dt.strftime("%Y-%m-%d")
            slot = dt.hour // 2
            key = f"{date_key}_{slot}"
            if key not in groups:
                groups[key] = []
            groups[key].append(c)
        agg = []
        for chunk in groups.values():
            agg.append({
                "time": chunk[0]["time"],
                "open": chunk[0]["open"],
                "high": max(x["high"] for x in chunk),
                "low": min(x["low"] for x in chunk),
                "close": chunk[-1]["close"],
                "volume": round(sum(x.get("volume", 0) for x in chunk), 2)
            })
        return agg

    # 3h from 1h bars
    if tf.lower() == "3h" and len(candles) > 1:
        if avg_step >= 10000:  # Already 3h bars
            return candles
        groups = {}
        for c in candles:
            dt = datetime.fromtimestamp(c["time"], tz=timezone.utc)
            date_key = dt.strftime("%Y-%m-%d")
            slot = dt.hour // 3
            key = f"{date_key}_{slot}"
            if key not in groups:
                groups[key] = []
            groups[key].append(c)
        agg = []
        for chunk in groups.values():
            agg.append({
                "time": chunk[0]["time"],
                "open": chunk[0]["open"],
                "high": max(x["high"] for x in chunk),
                "low": min(x["low"] for x in chunk),
                "close": chunk[-1]["close"],
                "volume": round(sum(x.get("volume", 0) for x in chunk), 2)
            })
        return agg

    # 4h from 1h bars respecting daily session boundaries
    if tf.lower() == "4h" and len(candles) > 1:
        if avg_step >= 13000:  # Already 4h bars
            return candles
        groups = {}
        for c in candles:
            dt = datetime.fromtimestamp(c["time"], tz=timezone.utc)
            date_key = dt.strftime("%Y-%m-%d")
            slot = dt.hour // 4
            key = f"{date_key}_{slot}"
            if key not in groups:
                groups[key] = []
            groups[key].append(c)
        agg = []
        for chunk in groups.values():
            agg.append({
                "time": chunk[0]["time"],
                "open": chunk[0]["open"],
                "high": max(x["high"] for x in chunk),
                "low": min(x["low"] for x in chunk),
                "close": chunk[-1]["close"],
                "volume": round(sum(x.get("volume", 0) for x in chunk), 2)
            })
        return agg

    # 6h from 1h bars
    if tf.lower() == "6h" and len(candles) > 1:
        if avg_step >= 20000:  # Already 6h bars
            return candles
        groups = {}
        for c in candles:
            dt = datetime.fromtimestamp(c["time"], tz=timezone.utc)
            date_key = dt.strftime("%Y-%m-%d")
            slot = dt.hour // 6
            key = f"{date_key}_{slot}"
            if key not in groups:
                groups[key] = []
            groups[key].append(c)
        agg = []
        for chunk in groups.values():
            agg.append({
                "time": chunk[0]["time"],
                "open": chunk[0]["open"],
                "high": max(x["high"] for x in chunk),
                "low": min(x["low"] for x in chunk),
                "close": chunk[-1]["close"],
                "volume": round(sum(x.get("volume", 0) for x in chunk), 2)
            })
        return agg

    # 12h from 1h bars
    if tf.lower() == "12h" and len(candles) > 1:
        if avg_step >= 40000:  # Already 12h bars
            return candles
        groups = {}
        for c in candles:
            dt = datetime.fromtimestamp(c["time"], tz=timezone.utc)
            date_key = dt.strftime("%Y-%m-%d")
            slot = dt.hour // 12
            key = f"{date_key}_{slot}"
            if key not in groups:
                groups[key] = []
            groups[key].append(c)
        agg = []
        for chunk in groups.values():
            agg.append({
                "time": chunk[0]["time"],
                "open": chunk[0]["open"],
                "high": max(x["high"] for x in chunk),
                "low": min(x["low"] for x in chunk),
                "close": chunk[-1]["close"],
                "volume": round(sum(x.get("volume", 0) for x in chunk), 2)
            })
        return agg

    # 3d from 1d bars (when daily bars were fetched)
    if tf in ("3d", "3D") and len(candles) >= 3:
        if avg_step >= 200000:  # Already 3d bars
            return candles
        if len(candles) > 1 and (candles[1]["time"] - candles[0]["time"]) < 170000:
            agg = []
            for idx in range(0, len(candles), 3):
                chunk = candles[idx:idx + 3]
                agg.append({
                    "time": chunk[0]["time"],
                    "open": chunk[0]["open"],
                    "high": max(x["high"] for x in chunk),
                    "low": min(x["low"] for x in chunk),
                    "close": chunk[-1]["close"],
                    "volume": round(sum(x.get("volume", 0) for x in chunk), 2)
                })
            return agg

    # 5d from 1d bars
    if tf in ("5d", "5D") and len(candles) >= 5:
        if avg_step >= 350000:  # Already 5d bars
            return candles
        agg = []
        for idx in range(0, len(candles), 5):
            chunk = candles[idx:idx + 5]
            agg.append({
                "time": chunk[0]["time"],
                "open": chunk[0]["open"],
                "high": max(x["high"] for x in chunk),
                "low": min(x["low"] for x in chunk),
                "close": chunk[-1]["close"],
                "volume": round(sum(x.get("volume", 0) for x in chunk), 2)
            })
        return agg

    # 2w from 1w bars
    if tf in ("2w", "2W") and len(candles) >= 2:
        if avg_step >= 1000000:  # Already 2w bars
            return candles
        agg = []
        for idx in range(0, len(candles), 2):
            chunk = candles[idx:idx + 2]
            agg.append({
                "time": chunk[0]["time"],
                "open": chunk[0]["open"],
                "high": max(x["high"] for x in chunk),
                "low": min(x["low"] for x in chunk),
                "close": chunk[-1]["close"],
                "volume": round(sum(x.get("volume", 0) for x in chunk), 2)
            })
        return agg

    # 3M (quarterly) from 1M bars
    if tf == "3M":
        if avg_step >= 6000000:
            return candles
        groups = {}
        for c in candles:
            dt = datetime.fromtimestamp(c["time"], tz=timezone.utc)
            q = (dt.month - 1) // 3
            key = f"{dt.year}-Q{q}"
            if key not in groups:
                groups[key] = []
            groups[key].append(c)
        agg = []
        for chunk in groups.values():
            agg.append({
                "time": chunk[0]["time"],
                "open": chunk[0]["open"],
                "high": max(x["high"] for x in chunk),
                "low": min(x["low"] for x in chunk),
                "close": chunk[-1]["close"],
                "volume": round(sum(x.get("volume", 0) for x in chunk), 2)
            })
        return agg

    # 6M (semi-annual) from 1M bars
    if tf == "6M":
        if avg_step >= 13000000:
            return candles
        groups = {}
        for c in candles:
            dt = datetime.fromtimestamp(c["time"], tz=timezone.utc)
            half = (dt.month - 1) // 6
            key = f"{dt.year}-H{half}"
            if key not in groups:
                groups[key] = []
            groups[key].append(c)
        agg = []
        for chunk in groups.values():
            agg.append({
                "time": chunk[0]["time"],
                "open": chunk[0]["open"],
                "high": max(x["high"] for x in chunk),
                "low": min(x["low"] for x in chunk),
                "close": chunk[-1]["close"],
                "volume": round(sum(x.get("volume", 0) for x in chunk), 2)
            })
        return agg

    # 1Y (yearly) from 1M bars
    if tf in ("1y", "1Y"):
        if avg_step >= 28000000:
            return candles
        groups = {}
        for c in candles:
            dt = datetime.fromtimestamp(c["time"], tz=timezone.utc)
            key = f"{dt.year}"
            if key not in groups:
                groups[key] = []
            groups[key].append(c)
        agg = []
        for chunk in groups.values():
            agg.append({
                "time": chunk[0]["time"],
                "open": chunk[0]["open"],
                "high": max(x["high"] for x in chunk),
                "low": min(x["low"] for x in chunk),
                "close": chunk[-1]["close"],
                "volume": round(sum(x.get("volume", 0) for x in chunk), 2)
            })
        return agg

    return candles


def fetch_binance_klines(symbol: str, interval: str = "1h", limit: int = 500, end_time: int = None) -> list:
    sym = symbol.upper().strip()
    tf = BINANCE_INTERVALS.get(interval, "1h")
    lim = max(10, min(int(limit), 1000))

    if interval in ("5d", "5D") and not end_time:
        # Multi-batch up to 3000 daily candles from Binance to provide ~600 5D candles (8+ years)
        raw = []
        cur_end = None
        for _ in range(3):
            u = f"https://api.binance.com/api/v3/klines?symbol={urllib.parse.quote(sym)}&interval=1d&limit=1000"
            if cur_end:
                u += f"&endTime={cur_end}"
            batch = _http_get_json(u, timeout=6.0)
            if not batch or not isinstance(batch, list):
                break
            raw = batch + raw
            if len(batch) < 1000:
                break
            cur_end = int(batch[0][0]) - 1
    else:
        if interval in ("5d", "5D"):
            req_lim = min(lim * 5, 1000)
        elif interval in ("45m", "3h"):
            req_lim = min(lim * 3, 1000)
        elif interval in ("2w", "2W"):
            req_lim = min(lim * 2, 1000)
        elif interval in ("3M", "6M", "1y", "1Y"):
            req_lim = 1000
        else:
            req_lim = lim

        url = f"https://api.binance.com/api/v3/klines?symbol={urllib.parse.quote(sym)}&interval={tf}&limit={req_lim}"
        if end_time:
            millis = int(end_time) * 1000 if int(end_time) < 1e11 else int(end_time)
            url += f"&endTime={millis}"
        raw = _http_get_json(url, timeout=6.0)

    candles = []
    for k in raw:
        candles.append({
            "time": int(k[0]) // 1000,
            "open": float(k[1]),
            "high": float(k[2]),
            "low": float(k[3]),
            "close": float(k[4]),
            "volume": float(k[5])
        })
    candles = aggregate_candles(candles, interval)
    return candles[-int(limit):]


def fetch_bybit_klines(symbol: str, interval: str = "1h", limit: int = 500, end_time: int = None) -> list:
    sym = symbol.upper().strip()
    tf = BYBIT_INTERVALS.get(interval, "60")
    lim = max(10, min(int(limit), 1000))
    if interval in ("45m", "3h"):
        req_lim = min(lim * 3, 1000)
    elif interval in ("5d", "5D"):
        req_lim = min(lim * 5, 1000)
    elif interval in ("2w", "2W"):
        req_lim = min(lim * 2, 1000)
    elif interval in ("3M", "6M", "1y", "1Y"):
        req_lim = 1000
    else:
        req_lim = lim

    url = f"https://api.bybit.com/v5/market/kline?category=spot&symbol={urllib.parse.quote(sym)}&interval={tf}&limit={req_lim}"
    if end_time:
        millis = int(end_time) * 1000 if int(end_time) < 1e11 else int(end_time)
        url += f"&end={millis}"
    res = _http_get_json(url, timeout=6.0)
    rows = res.get("result", {}).get("list", [])
    candles = []
    for k in reversed(rows):
        candles.append({
            "time": int(k[0]) // 1000,
            "open": float(k[1]),
            "high": float(k[2]),
            "low": float(k[3]),
            "close": float(k[4]),
            "volume": float(k[5])
        })
    candles = aggregate_candles(candles, interval)
    return candles[-int(limit):]


def fetch_yahoo_klines(symbol: str, interval: str = "1h", limit: int = 500, end_time: int = None) -> list:
    sym = symbol.upper().strip()
    yf_int, yf_range = YAHOO_INTERVAL_MAP.get(interval, ("1d", "2y"))
    url = (
        f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}"
        f"?interval={yf_int}&range={yf_range}&includePrePost=false"
    )
    data = _http_get_json(url, timeout=7.0)
    result = (data.get("chart", {}).get("result") or [None])[0]
    if not result:
        raise ValueError(f"No Yahoo Finance data for {sym}")

    timestamps = result.get("timestamp") or []
    quote = ((result.get("indicators") or {}).get("quote") or [{}])[0]
    opens = quote.get("open") or []
    highs = quote.get("high") or []
    lows = quote.get("low") or []
    closes = quote.get("close") or []
    volumes = quote.get("volume") or []

    candles = []
    for i, ts in enumerate(timestamps):
        o = opens[i] if i < len(opens) else None
        h = highs[i] if i < len(highs) else None
        l = lows[i] if i < len(lows) else None
        c = closes[i] if i < len(closes) else None
        v = volumes[i] if i < len(volumes) and volumes[i] is not None else 0.0
        if None in (o, h, l, c):
            continue
        candles.append({
            "time": int(ts),
            "open": round(float(o), 6),
            "high": round(float(h), 6),
            "low": round(float(l), 6),
            "close": round(float(c), 6),
            "volume": round(float(v), 2)
        })

    # Filter trailing flat 0-volume synthetic doji artifacts (from pre/post market Yahoo queries)
    if len(candles) > 1 and candles[-1]["volume"] == 0.0 and candles[-1]["open"] == candles[-1]["high"] == candles[-1]["low"] == candles[-1]["close"]:
        candles.pop()

    # Aggregate candles for intervals that require grouping (4h, 3d, 5d, 2w, 3M, 6M, 1Y)
    candles = aggregate_candles(candles, interval)

    if end_time is not None:
        try:
            et_v = int(float(end_time))
            et_sec = et_v // 1000 if et_v > 100000000000 else et_v
            candles = [c for c in candles if c["time"] <= et_sec]
        except (ValueError, TypeError):
            pass

    return candles[-int(limit):]


def fetch_geckoterminal_klines(network: str, pool_address: str, interval: str = "1h", limit: int = 500) -> list:
    """Fetch real OHLCV candles from CoinGecko / GeckoTerminal DEX API."""
    tf_map = {
        "1m": ("minute", 1), "3m": ("minute", 1), "5m": ("minute", 5), "15m": ("minute", 15),
        "30m": ("minute", 15), "45m": ("minute", 15),
        "1h": ("hour", 1), "2h": ("hour", 1), "3h": ("hour", 1), "4h": ("hour", 4),
        "6h": ("hour", 1), "12h": ("hour", 12),
        "1d": ("day", 1), "1D": ("day", 1), "3d": ("day", 1), "5d": ("day", 1),
        "1w": ("day", 1), "1W": ("day", 1), "2w": ("day", 1), "2W": ("day", 1),
        "1M": ("day", 1), "3M": ("day", 1), "6M": ("day", 1), "1y": ("day", 1), "1Y": ("day", 1)
    }
    timeframe, agg = tf_map.get(interval, ("hour", 1))
    cache_key = f"gt_klines:{network}:{pool_address}:{timeframe}:{agg}:{limit}"
    cached = _cache_get(cache_key, 12.0)
    if cached:
        return cached

    req_limit = min(max(20, int(limit) * 2), 1000)
    url = f"https://api.geckoterminal.com/api/v2/networks/{network}/pools/{pool_address}/ohlcv/{timeframe}?aggregate={agg}&limit={req_limit}"
    res = _http_get_json(url, timeout=7.0)
    bars = res.get("data", {}).get("attributes", {}).get("ohlcv_list", [])
    candles = []
    for b in reversed(bars):
        candles.append({
            "time": int(b[0]),
            "open": float(b[1]),
            "high": float(b[2]),
            "low": float(b[3]),
            "close": float(b[4]),
            "volume": round(float(b[5]), 2)
        })
    candles = aggregate_candles(candles, interval)
    candles = candles[-int(limit):]
    if candles:
        _cache_set(cache_key, candles)
    return candles


def fetch_coingecko_klines(coin_id: str, interval: str = "1h", limit: int = 500) -> list:
    """Fallback OHLC fetcher directly from CoinGecko Coins OHLC API."""
    if interval in ("1m", "3m", "5m", "15m", "30m"):
        days = 1
    elif interval in ("45m", "1h", "2h", "3h", "4h"):
        days = 7
    elif interval in ("6h", "12h", "1d", "1D"):
        days = 30
    elif interval in ("3d", "5d", "1w", "1W"):
        days = 90
    else:
        days = 365

    cache_key = f"cg_klines:{coin_id}:{days}"
    cached = _cache_get(cache_key, 30.0)
    if not cached:
        url = f"https://api.coingecko.com/api/v3/coins/{coin_id}/ohlc?vs_currency=usd&days={days}"
        raw = _http_get_json(url, timeout=7.0)
        candles = []
        for row in raw:
            candles.append({
                "time": int(row[0]) // 1000,
                "open": float(row[1]),
                "high": float(row[2]),
                "low": float(row[3]),
                "close": float(row[4]),
                "volume": 100.0
            })
        cached = _cache_set(cache_key, candles)

    candles = aggregate_candles(cached, interval)
    return candles[-int(limit):]


def generate_synthetic_klines(symbol: str, interval: str = "1h", limit: int = 300) -> list:
    """Offline fallback generator so the chart always works even without internet."""
    step_map = {
        "1m": 60, "3m": 180, "5m": 300, "15m": 900, "30m": 1800,
        "1h": 3600, "2h": 7200, "4h": 14400, "6h": 21600,
        "12h": 43200, "1d": 86400, "3d": 259200, "5d": 432000,
        "1w": 604800, "2w": 1209600,
        "1M": 2592000, "3M": 7776000, "6M": 15552000,
        "1y": 31536000, "1Y": 31536000
    }
    step = step_map.get(interval, 3600)
    now = (int(time.time()) // step) * step
    sym_seed = sum(ord(ch) for ch in symbol.upper())
    base_price = 68000.0 if "BTC" in symbol.upper() else (2600.0 if "ETH" in symbol.upper() else 150.0)
    candles = []
    price = base_price
    for i in range(limit):
        ts = now - (limit - 1 - i) * step
        wave = math.sin((i + sym_seed) * 0.11) * (base_price * 0.004) + math.cos(i * 0.037) * (base_price * 0.003)
        open_p = price
        close_p = max(0.0001, open_p + wave)
        high_p = max(open_p, close_p) + abs(wave) * 0.65 + base_price * 0.0012
        low_p = min(open_p, close_p) - abs(wave) * 0.55 - base_price * 0.0012
        vol = round(120.0 + abs(wave) * 25.0 + (i % 17) * 18.0, 2)
        candles.append({
            "time": ts,
            "open": round(open_p, 4),
            "high": round(high_p, 4),
            "low": round(low_p, 4),
            "close": round(close_p, 4),
            "volume": vol
        })
        price = close_p
    return candles


def get_klines(symbol: str, interval: str = "1h", limit: int = 500, end_time: int = None, db_path: str = None) -> dict:
    raw_sym = symbol.upper().strip()
    sym = SYMBOL_ALIASES.get(raw_sym, raw_sym)
    tf = interval.strip() if interval else "1h"

    end_time_sec = None
    if end_time is not None:
        try:
            et_val = int(float(end_time))
            end_time_sec = et_val // 1000 if et_val > 100000000000 else et_val
        except (ValueError, TypeError):
            end_time_sec = None

    # 1. Check custom dataset in SQLite first
    custom = get_custom_dataset(sym, tf, db_path=db_path)
    if custom:
        candles_slice = custom
        if end_time_sec is not None:
            candles_slice = [c for c in custom if c["time"] <= end_time_sec]
        return {
            "symbol": sym,
            "interval": tf,
            "source": "CUSTOM_DB",
            "candles": candles_slice[-int(limit):]
        }

    cache_key = f"klines:{sym}:{tf}:{limit}:{end_time or ''}"
    cached = _cache_get(cache_key, _CACHE_TTL["klines"])
    if cached:
        return cached

    # 2. Check DEX & Special Crypto Tokens (DIEM, VVV, etc.)
    if sym in KNOWN_DEX_TOKENS and KNOWN_DEX_TOKENS[sym]["source"] == "GECKOTERMINAL":
        cfg = KNOWN_DEX_TOKENS[sym]
        try:
            candles = fetch_geckoterminal_klines(cfg["network"], cfg["pool_address"], tf, limit)
            if candles:
                if end_time_sec is not None:
                    candles = [c for c in candles if c["time"] <= end_time_sec]
                return _cache_set(cache_key, {"symbol": sym, "interval": tf, "source": "GECKOTERMINAL", "candles": candles[-int(limit):]})
        except Exception:
            pass
        try:
            candles = fetch_coingecko_klines(cfg["coingecko_id"], tf, limit)
            if candles:
                if end_time_sec is not None:
                    candles = [c for c in candles if c["time"] <= end_time_sec]
                return _cache_set(cache_key, {"symbol": sym, "interval": tf, "source": "COINGECKO", "candles": candles[-int(limit):]})
        except Exception:
            pass

    if sym == "VVVUSDT":
        try:
            candles = fetch_bybit_klines(sym, tf, limit, end_time=end_time_sec)
            if candles:
                return _cache_set(cache_key, {"symbol": sym, "interval": tf, "source": "BYBIT", "candles": candles})
        except Exception:
            pass
        try:
            candles = fetch_geckoterminal_klines("base", "0xdebaebe5b2729f7d62072b2ea40472d78d2c1626", tf, limit)
            if candles:
                if end_time_sec is not None:
                    candles = [c for c in candles if c["time"] <= end_time_sec]
                return _cache_set(cache_key, {"symbol": sym, "interval": tf, "source": "GECKOTERMINAL", "candles": candles[-int(limit):]})
        except Exception:
            pass
        try:
            candles = fetch_coingecko_klines("venice-token", tf, limit)
            if candles:
                if end_time_sec is not None:
                    candles = [c for c in candles if c["time"] <= end_time_sec]
                return _cache_set(cache_key, {"symbol": sym, "interval": tf, "source": "COINGECKO", "candles": candles[-int(limit):]})
        except Exception:
            pass

    # 3. Crypto vs Traditional Asset routing
    if is_crypto_symbol(sym):
        try:
            candles = fetch_binance_klines(sym, tf, limit, end_time=end_time_sec)
            return _cache_set(cache_key, {"symbol": sym, "interval": tf, "source": "BINANCE", "candles": candles})
        except Exception:
            try:
                candles = fetch_bybit_klines(sym, tf, limit, end_time=end_time_sec)
                if candles:
                    return _cache_set(cache_key, {"symbol": sym, "interval": tf, "source": "BYBIT", "candles": candles})
            except Exception:
                pass
    else:
        try:
            candles = fetch_yahoo_klines(sym, tf, limit, end_time=end_time_sec)
            if candles:
                return _cache_set(cache_key, {"symbol": sym, "interval": tf, "source": "YAHOO", "candles": candles[-int(limit):]})
        except Exception:
            pass

    # Fallback if symbol is crypto on Yahoo or offline
    try:
        candles = fetch_yahoo_klines(sym, tf, limit, end_time=end_time_sec)
        if candles:
            return _cache_set(cache_key, {"symbol": sym, "interval": tf, "source": "YAHOO", "candles": candles[-int(limit):]})
    except Exception:
        pass

    candles = generate_synthetic_klines(sym, tf, min(int(limit), 400))
    return _cache_set(cache_key, {"symbol": sym, "interval": tf, "source": "SYNTHETIC_FALLBACK", "candles": candles})


# --- 2. Orderbook Depth & Liquidity Walls ---

def get_orderbook_walls(symbol: str = "BTCUSDT", limit: int = 500) -> dict:
    sym = symbol.upper().strip()
    cache_key = f"ob:{sym}:{limit}"
    cached = _cache_get(cache_key, _CACHE_TTL["orderbook"])
    if cached:
        return cached

    if is_crypto_symbol(sym):
        # 1. Primary: Binance Spot Depth (500 levels for deep aggregation)
        try:
            lim = 500 if limit >= 100 else 100
            url = f"https://api.binance.com/api/v3/depth?symbol={urllib.parse.quote(sym)}&limit={lim}"
            raw = _http_get_json(url, timeout=5.0)
            bids = [[float(p), float(q)] for p, q in (raw.get("bids") or [])]
            asks = [[float(p), float(q)] for p, q in (raw.get("asks") or [])]
            if bids and asks:
                return _cache_set(cache_key, _analyze_orderbook(sym, bids, asks, source="BINANCE"))
        except Exception:
            pass

        # 2. Fallback: Bybit Spot Orderbook (up to 200 levels)
        try:
            url = f"https://api.bybit.com/v5/market/orderbook?category=spot&symbol={urllib.parse.quote(sym)}&limit=200"
            res = _http_get_json(url, timeout=5.0)
            result_obj = res.get("result") or {}
            raw_bids = result_obj.get("b") or []
            raw_asks = result_obj.get("a") or []
            bids = [[float(p), float(q)] for p, q in raw_bids]
            asks = [[float(p), float(q)] for p, q in raw_asks]
            if bids and asks:
                return _cache_set(cache_key, _analyze_orderbook(sym, bids, asks, source="BYBIT"))
        except Exception:
            pass

    # 3. Synthetic depth around latest candle price if non-crypto or offline
    kdata = get_klines(sym, "15m", 20)
    candles = kdata.get("candles") or []
    mid = candles[-1]["close"] if candles else 100.0
    step = max(mid * 0.0004, 0.01)
    bids = [[round(mid - (i + 1) * step, 4), round(1.2 + (i % 9) * 1.8 + (15 if i % 12 == 0 else 0), 3)] for i in range(100)]
    asks = [[round(mid + (i + 1) * step, 4), round(1.1 + (i % 8) * 1.7 + (14 if i % 13 == 0 else 0), 3)] for i in range(100)]
    return _cache_set(cache_key, _analyze_orderbook(sym, bids, asks, source="SYNTHETIC"))


def _analyze_orderbook(symbol: str, bids: list, asks: list, source: str = "BINANCE") -> dict:
    total_bid_qty = sum(b[1] for b in bids)
    total_ask_qty = sum(a[1] for a in asks)
    total_bid_usd = sum(b[0] * b[1] for b in bids)
    total_ask_usd = sum(a[0] * a[1] for a in asks)
    denom = total_bid_usd + total_ask_usd
    imbalance = ((total_bid_usd - total_ask_usd) / denom) if denom > 0 else 0.0

    top_bids = sorted(bids, key=lambda x: x[0] * x[1], reverse=True)[:12]
    top_asks = sorted(asks, key=lambda x: x[0] * x[1], reverse=True)[:12]

    best_bid = bids[0][0] if bids else 0.0
    best_ask = asks[0][0] if asks else 0.0
    spread = best_ask - best_bid if (best_ask and best_bid) else 0.0

    return {
        "symbol": symbol,
        "source": source,
        "bestBid": best_bid,
        "bestAsk": best_ask,
        "spread": round(spread, 6),
        "totalBidQty": round(total_bid_qty, 4),
        "totalAskQty": round(total_ask_qty, 4),
        "totalBidUsd": round(total_bid_usd, 2),
        "totalAskUsd": round(total_ask_usd, 2),
        "imbalance": round(imbalance, 4),
        "bidWalls": [{"price": p, "qty": q, "usd": round(p * q, 2)} for p, q in top_bids],
        "askWalls": [{"price": p, "qty": q, "usd": round(p * q, 2)} for p, q in top_asks],
        "bids": bids[:200],
        "asks": asks[:200]
    }


# --- 3. Watchlist Live Tickers ---

def _fetch_yahoo_single_quote(symbol: str) -> dict:
    sym = symbol.upper().strip()
    try:
        url = (
            f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}"
            f"?interval=1d&range=1d&includePrePost=false"
        )
        data = _http_get_json(url, timeout=5.0)
        res_list = data.get("chart", {}).get("result") or []
        if not res_list:
            return {"symbol": sym, "price": None, "changePct": None, "high24h": None, "low24h": None, "volume24h": None}
        meta = res_list[0].get("meta") or {}
        price = meta.get("regularMarketPrice")
        prev = meta.get("chartPreviousClose") or meta.get("previousClose")
        if price is None:
            quote_obj = ((res_list[0].get("indicators") or {}).get("quote") or [{}])[0]
            closes = quote_obj.get("close") or []
            price = closes[-1] if closes else None
        p = round(float(price), 4) if price is not None else None
        chg = 0.0
        if p is not None and prev and float(prev) > 0:
            chg = round(((p - float(prev)) / float(prev) * 100.0), 2)
        return {
            "symbol": sym,
            "price": p,
            "changePct": chg,
            "high24h": meta.get("regularMarketDayHigh"),
            "low24h": meta.get("regularMarketDayLow"),
            "volume24h": meta.get("regularMarketVolume")
        }
    except Exception:
        return {"symbol": sym, "price": None, "changePct": None, "high24h": None, "low24h": None, "volume24h": None}


def _fetch_bybit_single_quote(symbol: str = "VVVUSDT") -> dict:
    sym = symbol.upper().strip()
    try:
        url = f"https://api.bybit.com/v5/market/tickers?category=spot&symbol={urllib.parse.quote(sym)}"
        data = _http_get_json(url, timeout=5.0)
        items = data.get("result", {}).get("list", [])
        if items:
            t = items[0]
            last_p = float(t.get("lastPrice") or 0.0)
            chg_pct = float(t.get("price24hPcnt") or 0.0) * 100.0
            return {
                "symbol": sym,
                "price": last_p,
                "changePct": round(chg_pct, 2),
                "high24h": float(t.get("highPrice24h") or 0.0),
                "low24h": float(t.get("lowPrice24h") or 0.0),
                "volume24h": float(t.get("turnover24h") or 0.0)
            }
    except Exception:
        pass
    return {"symbol": sym, "price": None, "changePct": None, "high24h": None, "low24h": None, "volume24h": None}


def _fetch_dex_single_quote(token_addr: str, symbol: str) -> dict:
    sym = symbol.upper().strip()
    try:
        url = f"https://api.dexscreener.com/latest/dex/tokens/{token_addr}"
        data = _http_get_json(url, timeout=5.0)
        pairs = data.get("pairs") or []
        if pairs:
            best_pair = max(pairs, key=lambda p: float(p.get("liquidity", {}).get("usd") or 0.0))
            price = float(best_pair.get("priceUsd") or 0.0)
            chg = float(best_pair.get("priceChange", {}).get("h24") or 0.0)
            vol = float(best_pair.get("volume", {}).get("h24") or 0.0)
            return {
                "symbol": sym,
                "price": price,
                "changePct": round(chg, 2),
                "high24h": round(price * (1.0 + abs(chg) / 200.0), 4),
                "low24h": round(price * (1.0 - abs(chg) / 200.0), 4),
                "volume24h": vol
            }
    except Exception:
        pass
    return {"symbol": sym, "price": None, "changePct": None, "high24h": None, "low24h": None, "volume24h": None}


def get_watchlist_tickers(db_path: str = None) -> list:
    cached = _cache_get("watchlist_tickers", _CACHE_TTL["tickers"])
    if cached:
        return cached

    wl = get_watchlist(db_path=db_path)
    binance_crypto_syms = [
        item["symbol"] for item in wl
        if (item["source"] == "BINANCE" or is_crypto_symbol(item["symbol"])) and item["symbol"] not in NON_BINANCE_CRYPTOS
    ]
    binance_map = {}

    if binance_crypto_syms:
        try:
            url = f"https://api.binance.com/api/v3/ticker/24hr?symbols={urllib.parse.quote(json.dumps(binance_crypto_syms, separators=(',', ':')))}"
            tickers_data = _http_get_json(url, timeout=5.0)
            if isinstance(tickers_data, list):
                for t in tickers_data:
                    s = t.get("symbol")
                    if s:
                        binance_map[s] = {
                            "price": float(t.get("lastPrice") or 0.0),
                            "changePct": float(t.get("priceChangePercent") or 0.0),
                            "high24h": float(t.get("highPrice") or 0.0),
                            "low24h": float(t.get("lowPrice") or 0.0),
                            "volume24h": float(t.get("quoteVolume") or 0.0)
                        }
        except Exception:
            try:
                all_tickers = _http_get_json("https://api.binance.com/api/v3/ticker/24hr", timeout=5.0)
                if isinstance(all_tickers, list):
                    sym_set = set(binance_crypto_syms)
                    for t in all_tickers:
                        s = t.get("symbol")
                        if s in sym_set:
                            binance_map[s] = {
                                "price": float(t.get("lastPrice") or 0.0),
                                "changePct": float(t.get("priceChangePercent") or 0.0),
                                "high24h": float(t.get("highPrice") or 0.0),
                                "low24h": float(t.get("lowPrice") or 0.0),
                                "volume24h": float(t.get("quoteVolume") or 0.0)
                            }
            except Exception:
                pass

    # For special / DEX cryptos (VVVUSDT, DIEMUSDT, etc.)
    dex_crypto_map = {}
    for item in wl:
        sym = item["symbol"]
        if sym in ("VVVUSDT", "VVV", "VENICE"):
            q = _fetch_bybit_single_quote("VVVUSDT")
            if q and q.get("price") is not None:
                dex_crypto_map[sym] = q
        elif sym in ("DIEMUSDT", "DIEM", "DIEMUSD"):
            q = _fetch_dex_single_quote("0xf4d97f2da56e8c3098f3a8d538db630a2606a024", sym)
            if q and q.get("price") is not None:
                dex_crypto_map[sym] = q

    # Check Bybit fallback for any missing cryptos
    missing_cryptos = [s for s in binance_crypto_syms if s not in binance_map and s not in dex_crypto_map]
    for ms in missing_cryptos:
        bq = _fetch_bybit_single_quote(ms)
        if bq and bq.get("price") is not None:
            dex_crypto_map[ms] = bq

    # For non-crypto or symbols not found on Binance/DEX, fetch Yahoo Finance quote
    yahoo_map = {}
    other_syms = [
        item["symbol"] for item in wl
        if item["symbol"] not in binance_map and item["symbol"] not in dex_crypto_map and not item["source"].startswith("CUSTOM")
    ]
    if other_syms:
        try:
            with ThreadPoolExecutor(max_workers=min(8, len(other_syms))) as executor:
                y_results = list(executor.map(_fetch_yahoo_single_quote, other_syms))
            for yr in y_results:
                if yr and yr.get("price") is not None:
                    yahoo_map[yr["symbol"]] = yr
        except Exception:
            pass

    results = []
    for item in wl:
        sym = item["symbol"]
        if sym in binance_map:
            info = binance_map[sym]
            results.append({
                **item,
                **info
            })
        elif sym in dex_crypto_map:
            info = dex_crypto_map[sym]
            results.append({
                **item,
                **info
            })
        elif sym in yahoo_map:
            info = yahoo_map[sym]
            results.append({
                **item,
                **info
            })
        else:
            # Check custom dataset or cached klines without blocking long
            custom = get_custom_dataset(sym, db_path=db_path)
            if custom and len(custom) >= 2:
                last_c = custom[-1]["close"]
                prev_c = custom[-2]["close"]
                chg = ((last_c - prev_c) / prev_c * 100.0) if prev_c else 0.0
                results.append({
                    **item,
                    "price": last_c,
                    "changePct": round(chg, 2),
                    "high24h": custom[-1]["high"],
                    "low24h": custom[-1]["low"],
                    "volume24h": custom[-1].get("volume", 0.0)
                })
            else:
                results.append({
                    **item,
                    "price": None,
                    "changePct": None,
                    "high24h": None,
                    "low24h": None,
                    "volume24h": None
                })

    return _cache_set("watchlist_tickers", results)


# --- 4. CSV / JSON Custom Dataset Parser ---

def parse_imported_candles(raw_text: str, fmt: str = "auto") -> list:
    """
    Parses CSV or JSON OHLCV text into sorted [{time, open, high, low, close, volume}].
    Supports UNIX seconds, UNIX milliseconds, or ISO date strings (YYYY-MM-DD[ HH:MM:SS]).
    """
    text = (raw_text or "").strip()
    if not text:
        raise ValueError("Empty dataset content")

    rows = []
    if fmt == "json" or text.startswith("[") or text.startswith("{"):
        parsed = json.loads(text)
        if isinstance(parsed, dict):
            parsed = parsed.get("candles") or parsed.get("data") or []
        for item in parsed:
            if isinstance(item, list) and len(item) >= 5:
                rows.append({
                    "time": _parse_timestamp(item[0]),
                    "open": float(item[1]),
                    "high": float(item[2]),
                    "low": float(item[3]),
                    "close": float(item[4]),
                    "volume": float(item[5]) if len(item) > 5 else 0.0
                })
            elif isinstance(item, dict):
                t_val = item.get("time") or item.get("timestamp") or item.get("date") or item.get("Date")
                rows.append({
                    "time": _parse_timestamp(t_val),
                    "open": float(item.get("open") if "open" in item else item.get("Open")),
                    "high": float(item.get("high") if "high" in item else item.get("High")),
                    "low": float(item.get("low") if "low" in item else item.get("Low")),
                    "close": float(item.get("close") if "close" in item else item.get("Close")),
                    "volume": float(item.get("volume") or item.get("Volume") or 0.0)
                })
    else:
        reader = csv.reader(io.StringIO(text))
        header = None
        for line in reader:
            if not line or all(not c.strip() for c in line):
                continue
            first = line[0].strip()
            if header is None and any(ch.isalpha() for ch in first):
                header = [c.strip().lower() for c in line]
                continue
            if header:
                row_map = {header[i]: line[i].strip() for i in range(min(len(header), len(line)))}
                t_val = row_map.get("time") or row_map.get("timestamp") or row_map.get("date") or row_map.get("datetime") or line[0]
                o_val = row_map.get("open") or line[1]
                h_val = row_map.get("high") or line[2]
                l_val = row_map.get("low") or line[3]
                c_val = row_map.get("close") or line[4]
                v_val = row_map.get("volume") or row_map.get("vol") or (line[5] if len(line) > 5 else "0")
                rows.append({
                    "time": _parse_timestamp(t_val),
                    "open": float(o_val),
                    "high": float(h_val),
                    "low": float(l_val),
                    "close": float(c_val),
                    "volume": float(v_val or 0.0)
                })
            else:
                if len(line) >= 5:
                    rows.append({
                        "time": _parse_timestamp(line[0]),
                        "open": float(line[1]),
                        "high": float(line[2]),
                        "low": float(line[3]),
                        "close": float(line[4]),
                        "volume": float(line[5]) if len(line) > 5 else 0.0
                    })

    # Filter, sanitize, deduplicate, and enforce OHLC invariants
    cleaned = []
    seen_times = set()
    for r in rows:
        t = r["time"]
        if t <= 0 or t in seen_times:
            continue
        o, h, l, c, v = r["open"], r["high"], r["low"], r["close"], r["volume"]
        if not (math.isfinite(o) and math.isfinite(h) and math.isfinite(l) and math.isfinite(c)):
            continue
        real_h = max(h, o, c)
        real_l = min(l, o, c)
        real_v = max(0.0, v) if math.isfinite(v) else 0.0
        seen_times.add(t)
        cleaned.append({
            "time": t,
            "open": o,
            "high": real_h,
            "low": real_l,
            "close": c,
            "volume": round(real_v, 4)
        })

    cleaned.sort(key=lambda x: x["time"])
    if not cleaned:
        raise ValueError("No valid OHLCV rows found in dataset")
    return cleaned


def _parse_timestamp(val) -> int:
    if val is None:
        return 0
    s = str(val).strip()
    try:
        num = float(s)
        if num > 1e11:
            return int(num // 1000)
        return int(num)
    except ValueError:
        pass

    from datetime import datetime, timezone
    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%dT%H:%M:%SZ", "%Y-%m-%d", "%Y/%m/%d %H:%M:%S", "%Y/%m/%d"):
        try:
            dt = datetime.strptime(s, fmt).replace(tzinfo=timezone.utc)
            return int(dt.timestamp())
        except ValueError:
            continue
    return 0


# --- Crypto Derivatives Metrics (Binance Futures & Fallback) ---

def get_futures_metrics(symbol: str = "BTCUSDT", metric: str = "all", interval: str = "1h", limit: int = 100) -> dict:
    """
    Fetch crypto derivatives metrics (Funding Rate, Open Interest, Long/Short Ratio)
    from Binance Futures, or produce synthetic realistic estimates if offline / non-crypto.
    """
    symbol = (symbol or "BTCUSDT").upper().strip()
    cache_key = f"futures:{symbol}:{metric}:{interval}:{limit}"
    cached = _cache_get(cache_key, ttl=30.0)
    if cached:
        return cached

    limit = max(10, min(500, int(limit)))
    period_map = {
        "1m": "5m", "3m": "5m", "5m": "5m", "15m": "15m", "30m": "30m",
        "1h": "1h", "2h": "2h", "4h": "4h", "6h": "6h", "12h": "12h",
        "1d": "1d", "3d": "1d", "1w": "1d", "1M": "1d"
    }
    period = period_map.get(interval, "1h")

    # Map interval to approximate seconds for synthetic generation
    sec_map = {
        "1m": 60, "3m": 180, "5m": 300, "15m": 900, "30m": 1800,
        "1h": 3600, "2h": 7200, "4h": 14400, "6h": 21600, "12h": 43200,
        "1d": 86400, "1w": 604800
    }
    step_sec = sec_map.get(interval, 3600)

    now_ts = int(time.time())
    result = {"symbol": symbol, "source": "BINANCE_FUTURES", "interval": interval}

    def _fetch_fr():
        try:
            url = f"https://fapi.binance.com/fapi/v1/fundingRate?symbol={symbol}&limit={limit}"
            raw = _http_get_json(url, timeout=4.0)
            if isinstance(raw, list) and len(raw) > 0:
                out = []
                for item in raw:
                    t = int(item.get("fundingTime", 0)) // 1000
                    r = float(item.get("fundingRate", 0.0))
                    out.append({"time": t, "rate": r, "markPrice": float(item.get("markPrice", 0.0))})
                return out
        except Exception:
            pass
        return []

    def _fetch_oi():
        try:
            url = f"https://fapi.binance.com/futures/data/openInterestHist?symbol={symbol}&period={period}&limit={limit}"
            raw = _http_get_json(url, timeout=4.0)
            if isinstance(raw, list) and len(raw) > 0:
                out = []
                for item in raw:
                    t = int(item.get("timestamp", 0)) // 1000
                    oi_contracts = float(item.get("sumOpenInterest", 0.0))
                    oi_val = float(item.get("sumOpenInterestValue", 0.0))
                    out.append({"time": t, "oi": oi_contracts, "oiValue": oi_val})
                return out
        except Exception:
            pass
        return []

    def _fetch_ls():
        try:
            url = f"https://fapi.binance.com/futures/data/topLongShortAccountRatio?symbol={symbol}&period={period}&limit={limit}"
            raw = _http_get_json(url, timeout=4.0)
            if isinstance(raw, list) and len(raw) > 0:
                out = []
                for item in raw:
                    t = int(item.get("timestamp", 0)) // 1000
                    long_pct = float(item.get("longAccount", 0.5))
                    short_pct = float(item.get("shortAccount", 0.5))
                    ratio = float(item.get("longShortRatio", 1.0))
                    out.append({"time": t, "longPct": long_pct, "shortPct": short_pct, "ratio": ratio})
                return out
        except Exception:
            pass
        return []

    tasks = {}
    if metric in ("all", "funding"):
        tasks["funding"] = _fetch_fr
    if metric in ("all", "oi", "open_interest"):
        tasks["oi"] = _fetch_oi
    if metric in ("all", "ls_ratio", "long_short"):
        tasks["ls"] = _fetch_ls

    fetched = {}
    if len(tasks) > 1:
        with ThreadPoolExecutor(max_workers=len(tasks)) as executor:
            future_to_key = {executor.submit(fn): k for k, fn in tasks.items()}
            for fut in future_to_key:
                k = future_to_key[fut]
                try:
                    fetched[k] = fut.result()
                except Exception:
                    fetched[k] = []
    elif len(tasks) == 1:
        k = list(tasks.keys())[0]
        fetched[k] = tasks[k]()

    # 1. Funding Rate
    if "funding" in tasks:
        funding_data = fetched.get("funding") or []
        if not funding_data:
            result["source"] = "SYNTHETIC_ESTIMATE"
            funding_step = 8 * 3600
            start_ts = now_ts - (limit * funding_step)
            for i in range(limit):
                t = start_ts + i * funding_step
                rate = 0.0001 + 0.00015 * math.sin(i / 6.0)
                funding_data.append({"time": t, "rate": round(rate, 6), "markPrice": 0.0})
        result["funding"] = funding_data

    # 2. Open Interest
    if "oi" in tasks:
        oi_data = fetched.get("oi") or []
        if not oi_data:
            result["source"] = "SYNTHETIC_ESTIMATE"
            start_ts = now_ts - (limit * step_sec)
            base_oi = 20000.0 if "BTC" in symbol else (150000.0 if "ETH" in symbol else 500000.0)
            for i in range(limit):
                t = start_ts + i * step_sec
                oi_val = base_oi * (1.0 + 0.15 * math.sin(i / 8.0) + 0.05 * math.cos(i / 3.0))
                usd_val = oi_val * 65000.0 if "BTC" in symbol else (oi_val * 3500.0 if "ETH" in symbol else oi_val * 100.0)
                oi_data.append({"time": t, "oi": round(oi_val, 2), "oiValue": round(usd_val, 2)})
        result["openInterest"] = oi_data

    # 3. Top Trader Long/Short Ratio
    if "ls" in tasks:
        ls_data = fetched.get("ls") or []
        if not ls_data:
            result["source"] = "SYNTHETIC_ESTIMATE"
            start_ts = now_ts - (limit * step_sec)
            for i in range(limit):
                t = start_ts + i * step_sec
                ratio = 1.20 + 0.25 * math.sin(i / 10.0)
                long_pct = ratio / (ratio + 1.0)
                short_pct = 1.0 - long_pct
                ls_data.append({"time": t, "longPct": round(long_pct, 4), "shortPct": round(short_pct, 4), "ratio": round(ratio, 4)})
        result["longShortRatio"] = ls_data

    _cache_set(cache_key, result)
    return result
    return result
