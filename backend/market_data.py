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
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone
import threading
from concurrent.futures import ThreadPoolExecutor

_BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if _BASE_DIR not in sys.path:
    sys.path.insert(0, _BASE_DIR)

import backend.database as _db
from backend.database import get_custom_dataset, get_custom_dataset_symbols, get_custom_datasets_batch, get_watchlist, normalize_symbol
from api._common import _get_ssl_context
from api.onchain import (
    _fetch_live_bgeometrics as _api_fetch_live_bgeometrics,
    _load_snapshot_payload as _api_load_btc_lth_snapshot,
    compute_btc_lth_inflation_metrics,
)
from api.yahoo import (
    HEADERS as YAHOO_HEADERS,
    aggregate_yahoo_candles,
    get_klines_data as _yf_get_klines_data,
    get_quotes_batch as _yf_get_quotes_batch,
    get_stock_fundamentals_data as _yf_get_stock_fundamentals,
    get_macro_buffett_data as _yf_get_macro_buffett,
    _load_fundamentals_snapshot,
)
from api.predictions import (
    _INTERVAL_SEC_MAP,
    is_prediction_symbol,
    fetch_prediction_klines,
    fetch_prediction_orderbook,
    fetch_prediction_quote,
    analyze_prediction_orderbook,
)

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
_CUSTOM_SYMS_CACHE = {}
_HTTP_EXECUTOR = ThreadPoolExecutor(max_workers=8)


def _http_get_json(url: str, timeout: float = 6.0, headers: dict = None):
    req_headers = headers or (YAHOO_HEADERS if "finance.yahoo.com" in url else {"User-Agent": USER_AGENT, "Accept": "application/json"})
    req = urllib.request.Request(url, headers=req_headers)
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
    "BTC": "BTCUSDT",
    "ETH": "ETHUSDT",
    "SOL": "SOLUSDT",
    "BNB": "BNBUSDT",
    "XRP": "XRPUSDT",
    "DOGE": "DOGEUSDT",
    "ADA": "ADAUSDT",
    "AVAX": "AVAXUSDT",
    "LINK": "LINKUSDT",
    "SUI": "SUIUSDT",
    "LTC": "LTCUSDT",
    "BCH": "BCHUSDT",
    "ARB": "ARBUSDT",
    "OP": "OPUSDT",
    "TON": "TONUSDT",
    "PEPE": "PEPEUSDT",
    "SHIB": "SHIBUSDT",
    "UNI": "UNIUSDT",
    "AAVE": "AAVEUSDT",
    "NEAR": "NEARUSDT",
    "APT": "APTUSDT",
    "INJ": "INJUSDT",
    "SEI": "SEIUSDT",
    "TIA": "TIAUSDT",
    "FET": "FETUSDT",
    "RNDR": "RNDRUSDT",
    "WIF": "WIFUSDT",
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


def aggregate_candles(candles: list, interval: str) -> list:
    return aggregate_yahoo_candles(candles, interval)


def fetch_binance_klines(symbol: str, interval: str = "1h", limit: int = 500, end_time: int = None) -> list:
    sym = symbol.upper().strip()
    tf = BINANCE_INTERVALS.get(interval, "1h")
    lim = max(1, min(int(limit), 1000))
    req_lim_base = max(10, lim)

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
            req_lim = min(req_lim_base * 5, 1000)
        elif interval in ("45m", "3h"):
            req_lim = min(req_lim_base * 3, 1000)
        elif interval in ("2w", "2W"):
            req_lim = min(req_lim_base * 2, 1000)
        elif interval in ("3M", "6M", "1y", "1Y"):
            req_lim = 1000
        else:
            req_lim = req_lim_base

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
    return candles[-lim:]


def fetch_bybit_klines(symbol: str, interval: str = "1h", limit: int = 500, end_time: int = None) -> list:
    sym = symbol.upper().strip()
    tf = BYBIT_INTERVALS.get(interval, "60")
    lim = max(1, min(int(limit), 1000))
    req_lim_base = max(10, lim)
    if interval in ("45m", "3h", "3d", "3D"):
        req_lim = min(req_lim_base * 3, 1000)
    elif interval in ("5d", "5D"):
        req_lim = min(req_lim_base * 5, 1000)
    elif interval in ("2w", "2W"):
        req_lim = min(req_lim_base * 2, 1000)
    elif interval in ("3M", "6M", "1y", "1Y"):
        req_lim = 1000
    else:
        req_lim = req_lim_base

    url = f"https://api.bybit.com/v5/market/kline?category=spot&symbol={urllib.parse.quote(sym, safe='')}&interval={tf}&limit={req_lim}"
    if end_time:
        millis = int(end_time) * 1000 if int(end_time) < 1e11 else int(end_time)
        url += f"&end={millis}"
    res = _http_get_json(url, timeout=6.0)
    rows = ((res or {}).get("result") or {}).get("list") or []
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
    return candles[-lim:]


_GECKO_TF_MAP = {
    "1m": ("minute", 1), "3m": ("minute", 1), "5m": ("minute", 5), "15m": ("minute", 15),
    "30m": ("minute", 15), "45m": ("minute", 15),
    "1h": ("hour", 1), "2h": ("hour", 1), "3h": ("hour", 1), "4h": ("hour", 4),
    "6h": ("hour", 1), "12h": ("hour", 12),
    "1d": ("day", 1), "1D": ("day", 1), "3d": ("day", 1), "3D": ("day", 1),
    "5d": ("day", 1), "5D": ("day", 1),
    "1w": ("day", 1), "1W": ("day", 1), "2w": ("day", 1), "2W": ("day", 1),
    "1M": ("day", 1), "3M": ("day", 1), "6M": ("day", 1), "1y": ("day", 1), "1Y": ("day", 1),
}


def fetch_yahoo_klines(symbol: str, interval: str = "1h", limit: int = 500, end_time: int = None) -> list:
    sym = symbol.upper().strip()
    lim = max(1, min(int(limit), 1000))
    et_sec = None
    if end_time is not None:
        try:
            et_v = int(float(end_time))
            et_sec = et_v // 1000 if et_v > 100000000000 else et_v
        except (ValueError, TypeError):
            et_sec = None

    yf_res = _yf_get_klines_data(sym, interval=interval, period2=et_sec)
    raw_bars = yf_res.get("candles") or []
    candles = []
    for b in raw_bars:
        ts = int(b[0])
        if et_sec is not None and ts > et_sec:
            continue
        candles.append({
            "time": ts,
            "open": round(float(b[1]), 6),
            "high": round(float(b[2]), 6),
            "low": round(float(b[3]), 6),
            "close": round(float(b[4]), 6),
            "volume": round(float(b[5]), 2),
        })
    return candles[-lim:]


def fetch_binance_futures_klines(symbol: str, interval: str = "1h", limit: int = 500, end_time: int = None) -> list:
    sym = symbol.upper().strip()
    tf = BINANCE_INTERVALS.get(interval, "1h")
    lim = max(1, min(int(limit), 1000))
    req_lim_base = max(10, lim)
    if interval in ("5d", "5D"):
        req_lim = min(req_lim_base * 5, 1000)
    elif interval in ("45m", "3h"):
        req_lim = min(req_lim_base * 3, 1000)
    elif interval in ("2w", "2W"):
        req_lim = min(req_lim_base * 2, 1000)
    elif interval in ("3M", "6M", "1y", "1Y"):
        req_lim = 1000
    else:
        req_lim = req_lim_base

    url = f"https://fapi.binance.com/fapi/v1/klines?symbol={urllib.parse.quote(sym)}&interval={tf}&limit={req_lim}"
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
    return candles[-lim:]


def _crypto_to_yahoo_symbol(sym: str) -> str:
    s = (sym or "").upper().strip()
    for quote in ("USDT", "USDC", "BUSD", "FDUSD"):
        if s.endswith(quote) and len(s) > len(quote):
            return f"{s[:-len(quote)]}-USD"
    if s.endswith("BTC") and len(s) > 3:
        return f"{s[:-3]}-BTC"
    return s


def fetch_geckoterminal_klines(network: str, pool_address: str, interval: str = "1h", limit: int = 500, end_time: int = None) -> list:
    """Fetch real OHLCV candles from CoinGecko / GeckoTerminal DEX API."""
    lim = max(1, min(int(limit), 1000))
    timeframe, agg = _GECKO_TF_MAP.get(interval, ("hour", 1))
    et_sec = None
    if end_time is not None:
        try:
            et_v = int(float(end_time))
            et_sec = et_v // 1000 if et_v > 100000000000 else et_v
        except (ValueError, TypeError):
            et_sec = None
    cache_key = f"gt_klines:{network}:{pool_address}:{interval}:{timeframe}:{agg}:{lim}:{et_sec or ''}"
    cached = _cache_get(cache_key, 12.0)
    if cached:
        return cached

    req_limit = min(max(20, lim * 2), 1000)
    url = f"https://api.geckoterminal.com/api/v2/networks/{network}/pools/{pool_address}/ohlcv/{timeframe}?aggregate={agg}&limit={req_limit}"
    if et_sec is not None:
        url += f"&before_timestamp={et_sec}"
    res = _http_get_json(url, timeout=7.0)
    bars = (((res or {}).get("data") or {}).get("attributes") or {}).get("ohlcv_list") or []
    candles = []
    for b in reversed(bars):
        t_val = int(b[0])
        if et_sec is not None and t_val > et_sec:
            continue
        candles.append({
            "time": t_val,
            "open": float(b[1]),
            "high": float(b[2]),
            "low": float(b[3]),
            "close": float(b[4]),
            "volume": round(float(b[5]), 2)
        })
    candles = aggregate_candles(candles, interval)
    candles = candles[-lim:]
    if candles:
        _cache_set(cache_key, candles)
    return candles


def fetch_coingecko_klines(coin_id: str, interval: str = "1h", limit: int = 500) -> list:
    """Fallback OHLC fetcher directly from CoinGecko Coins OHLC API."""
    lim = max(1, min(int(limit), 1000))
    if interval in ("1m", "3m", "5m", "15m", "30m"):
        days = 1
    elif interval in ("45m", "1h", "2h", "3h", "4h"):
        days = 7
    elif interval in ("6h", "12h", "1d", "1D"):
        days = 30
    elif interval in ("3d", "3D", "5d", "5D", "1w", "1W", "2w", "2W"):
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
    return candles[-lim:]


def generate_synthetic_klines(symbol: str, interval: str = "1h", limit: int = 300) -> list:
    """Offline fallback generator so the chart always works even without internet."""
    lim = max(1, min(int(limit), 1000))
    step_map = {
        "1m": 60, "3m": 180, "5m": 300, "15m": 900, "30m": 1800, "45m": 2700,
        "1h": 3600, "2h": 7200, "3h": 10800, "4h": 14400, "6h": 21600,
        "12h": 43200, "1d": 86400, "1D": 86400,
        "3d": 259200, "3D": 259200, "5d": 432000, "5D": 432000,
        "1w": 604800, "1W": 604800, "2w": 1209600, "2W": 1209600,
        "1M": 2592000, "3M": 7776000, "6M": 15552000,
        "1y": 31536000, "1Y": 31536000
    }
    step = step_map.get(interval, 3600)
    now = (int(time.time()) // step) * step
    sym_seed = sum(ord(ch) for ch in symbol.upper())
    base_price = 68000.0 if "BTC" in symbol.upper() else (2600.0 if "ETH" in symbol.upper() else 150.0)
    candles = []
    price = base_price
    for i in range(lim):
        ts = now - (lim - 1 - i) * step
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


def _get_custom_symbols_cached(db_path: str = None) -> set:
    key = (db_path or "", _db.CUSTOM_DATASET_VERSION)
    now = time.time()
    with _CACHE_LOCK:
        entry = _CUSTOM_SYMS_CACHE.get(key)
        if entry is not None and (now - entry["ts"]) < 3.0:
            return entry["syms"]
    syms = get_custom_dataset_symbols(db_path=db_path)
    with _CACHE_LOCK:
        _CUSTOM_SYMS_CACHE.clear()
        _CUSTOM_SYMS_CACHE[key] = {"ts": now, "syms": syms}
    return syms


def get_klines(symbol: str, interval: str = "1h", limit: int = 500, end_time: int = None, db_path: str = None) -> dict:
    norm_sym = normalize_symbol(symbol)
    sym = SYMBOL_ALIASES.get(norm_sym.upper(), norm_sym) if ":" not in norm_sym else norm_sym
    tf = interval.strip() if interval else "1h"
    lim = max(1, min(int(limit), 1000))

    end_time_sec = None
    if end_time is not None:
        try:
            et_val = int(float(end_time))
            end_time_sec = et_val // 1000 if et_val > 100000000000 else et_val
        except (ValueError, TypeError):
            end_time_sec = None

    # 1. Check custom dataset only if symbol exists in custom_datasets (0 SQLite calls for normal symbols)
    if sym in _get_custom_symbols_cached(db_path=db_path):
        custom = get_custom_dataset(sym, tf, db_path=db_path)
        if custom:
            candles_slice = custom
            if end_time_sec is not None:
                candles_slice = [c for c in custom if c["time"] <= end_time_sec]
            return {
                "symbol": sym,
                "interval": tf,
                "source": "CUSTOM_DB",
                "candles": candles_slice[-lim:]
            }

    # 1b. Prediction Markets (Polymarket / Kalshi)
    if is_prediction_symbol(sym):
        return fetch_prediction_klines(sym, interval=tf, limit=lim, end_time=end_time_sec)

    cache_key = f"klines:{sym}:{tf}:{lim}:{end_time_sec or ''}"
    cached = _cache_get(cache_key, _CACHE_TTL["klines"])
    if cached:
        return cached

    # 2. Check DEX & Special Crypto Tokens (DIEM, VVV, etc.) without falling through to Yahoo
    if sym in KNOWN_DEX_TOKENS:
        cfg = KNOWN_DEX_TOKENS[sym]
        dex_provider_ok = False
        dex_last_source = None
        if cfg["source"] == "BYBIT":
            try:
                candles = fetch_bybit_klines(sym, tf, lim, end_time=end_time_sec)
                if isinstance(candles, list):
                    dex_provider_ok = True
                    dex_last_source = "BYBIT"
                if candles:
                    return _cache_set(cache_key, {"symbol": sym, "interval": tf, "source": "BYBIT", "candles": candles})
            except Exception:
                pass
        try:
            candles = fetch_geckoterminal_klines(cfg["network"], cfg["pool_address"], tf, lim, end_time=end_time_sec)
            if isinstance(candles, list):
                dex_provider_ok = True
                dex_last_source = dex_last_source or "GECKOTERMINAL"
            if candles:
                if end_time_sec is not None:
                    candles = [c for c in candles if c["time"] <= end_time_sec]
                if candles:
                    return _cache_set(cache_key, {"symbol": sym, "interval": tf, "source": "GECKOTERMINAL", "candles": candles[-lim:]})
        except Exception:
            pass
        try:
            candles = fetch_coingecko_klines(cfg["coingecko_id"], tf, lim)
            if isinstance(candles, list):
                dex_provider_ok = True
                dex_last_source = dex_last_source or "COINGECKO"
            if candles:
                if end_time_sec is not None:
                    candles = [c for c in candles if c["time"] <= end_time_sec]
                if candles:
                    return _cache_set(cache_key, {"symbol": sym, "interval": tf, "source": "COINGECKO", "candles": candles[-lim:]})
        except Exception:
            pass
        if end_time_sec is not None and dex_provider_ok:
            return _cache_set(cache_key, {"symbol": sym, "interval": tf, "source": dex_last_source or "BYBIT", "candles": [], "endOfHistory": True})
        candles = generate_synthetic_klines(sym, tf, min(lim, 400))
        return _cache_set(cache_key, {"symbol": sym, "interval": tf, "source": "SYNTHETIC_FALLBACK", "candles": candles})

    # 3. Crypto vs Traditional Asset routing
    any_provider_ok = False
    last_ok_source = None
    if is_crypto_symbol(sym):
        try:
            candles = fetch_binance_klines(sym, tf, lim, end_time=end_time_sec)
            if isinstance(candles, list):
                any_provider_ok = True
                last_ok_source = "BINANCE"
            if candles:
                return _cache_set(cache_key, {"symbol": sym, "interval": tf, "source": "BINANCE", "candles": candles})
        except Exception:
            pass
        try:
            candles = fetch_bybit_klines(sym, tf, lim, end_time=end_time_sec)
            if isinstance(candles, list):
                any_provider_ok = True
                last_ok_source = last_ok_source or "BYBIT"
            if candles:
                return _cache_set(cache_key, {"symbol": sym, "interval": tf, "source": "BYBIT", "candles": candles})
        except Exception:
            pass
        try:
            candles = fetch_binance_futures_klines(sym, tf, lim, end_time=end_time_sec)
            if isinstance(candles, list):
                any_provider_ok = True
                last_ok_source = last_ok_source or "BINANCE_FUTURES"
            if candles:
                return _cache_set(cache_key, {"symbol": sym, "interval": tf, "source": "BINANCE_FUTURES", "candles": candles})
        except Exception:
            pass
        # Crypto fallback to Yahoo (convert BTCUSDT -> BTC-USD)
        try:
            yf_sym = _crypto_to_yahoo_symbol(sym)
            candles = fetch_yahoo_klines(yf_sym, tf, lim, end_time=end_time_sec)
            if isinstance(candles, list):
                any_provider_ok = True
                last_ok_source = last_ok_source or "YAHOO"
            if candles:
                return _cache_set(cache_key, {"symbol": sym, "interval": tf, "source": "YAHOO", "candles": candles[-lim:]})
        except Exception:
            pass
    else:
        try:
            candles = fetch_yahoo_klines(sym, tf, lim, end_time=end_time_sec)
            if isinstance(candles, list):
                any_provider_ok = True
                last_ok_source = "YAHOO"
            if candles:
                return _cache_set(cache_key, {"symbol": sym, "interval": tf, "source": "YAHOO", "candles": candles[-lim:]})
        except Exception:
            pass

    if end_time_sec is not None and any_provider_ok:
        return _cache_set(cache_key, {"symbol": sym, "interval": tf, "source": last_ok_source or "YAHOO", "candles": [], "endOfHistory": True})

    candles = generate_synthetic_klines(sym, tf, min(lim, 400))
    return _cache_set(cache_key, {"symbol": sym, "interval": tf, "source": "SYNTHETIC_FALLBACK", "candles": candles})


# --- 2. Orderbook Depth & Liquidity Walls ---

def _fetch_spot_orderbook(sym: str, limit: int = 1000):
    try:
        lim = 1000 if limit >= 500 else (500 if limit >= 100 else 100)
        url = f"https://api.binance.com/api/v3/depth?symbol={urllib.parse.quote(sym)}&limit={lim}"
        raw = _http_get_json(url, timeout=5.0)
        bids = [[float(p), float(q)] for p, q in (raw.get("bids") or [])]
        asks = [[float(p), float(q)] for p, q in (raw.get("asks") or [])]
        if bids and asks:
            return _analyze_orderbook(sym, bids, asks, source="BINANCE")
    except Exception:
        pass

    try:
        url = f"https://api.bybit.com/v5/market/orderbook?category=spot&symbol={urllib.parse.quote(sym)}&limit=200"
        res = _http_get_json(url, timeout=5.0)
        result_obj = res.get("result") or {}
        raw_bids = result_obj.get("b") or []
        raw_asks = result_obj.get("a") or []
        bids = [[float(p), float(q)] for p, q in raw_bids]
        asks = [[float(p), float(q)] for p, q in raw_asks]
        if bids and asks:
            return _analyze_orderbook(sym, bids, asks, source="BYBIT")
    except Exception:
        pass
    return None


def _fetch_futures_depth_walls(sym: str):
    """Fetch deep Binance USD-M Futures (or Bybit linear) orderbook walls for liquidity mapping."""
    bids, asks, src = [], [], None
    try:
        url = f"https://fapi.binance.com/fapi/v1/depth?symbol={urllib.parse.quote(sym)}&limit=1000"
        raw = _http_get_json(url, timeout=5.0)
        bids = [[float(p), float(q)] for p, q in (raw.get("bids") or [])]
        asks = [[float(p), float(q)] for p, q in (raw.get("asks") or [])]
        if bids and asks:
            src = "BINANCE_FUTURES"
    except Exception:
        bids, asks = [], []

    if not bids or not asks:
        try:
            url = f"https://api.bybit.com/v5/market/orderbook?category=linear&symbol={urllib.parse.quote(sym)}&limit=200"
            res = _http_get_json(url, timeout=5.0)
            result_obj = res.get("result") or {}
            bids = [[float(p), float(q)] for p, q in (result_obj.get("b") or [])]
            asks = [[float(p), float(q)] for p, q in (result_obj.get("a") or [])]
            if bids and asks:
                src = "BYBIT_FUTURES"
        except Exception:
            bids, asks = [], []

    if not bids or not asks:
        return None

    top_bids = sorted(bids, key=lambda x: x[0] * x[1], reverse=True)[:24]
    top_asks = sorted(asks, key=lambda x: x[0] * x[1], reverse=True)[:24]
    best_bid = bids[0][0] if bids else 0.0
    best_ask = asks[0][0] if asks else 0.0
    return {
        "source": src,
        "bestBid": best_bid,
        "bestAsk": best_ask,
        "totalBidUsd": round(sum(b[0] * b[1] for b in bids), 2),
        "totalAskUsd": round(sum(a[0] * a[1] for a in asks), 2),
        "bidWalls": [{"price": p, "qty": q, "usd": round(p * q, 2)} for p, q in top_bids],
        "askWalls": [{"price": p, "qty": q, "usd": round(p * q, 2)} for p, q in top_asks],
        "bids": bids[:1000],
        "asks": asks[:1000],
        "rawBids": bids,
        "rawAsks": asks,
    }


def get_orderbook_walls(symbol: str = "BTCUSDT", limit: int = 1000) -> dict:
    norm_sym = normalize_symbol(symbol or "BTCUSDT") or "BTCUSDT"
    sym = SYMBOL_ALIASES.get(norm_sym.upper(), norm_sym) if ":" not in norm_sym else norm_sym
    lim = max(1, min(int(limit), 1000))
    cache_key = f"ob:{sym}:{lim}"
    cached = _cache_get(cache_key, _CACHE_TTL["orderbook"])
    if cached:
        return cached

    if is_prediction_symbol(sym):
        raw_ob = fetch_prediction_orderbook(sym, limit=lim)
        if raw_ob:
            ob_res = analyze_prediction_orderbook(
                raw_ob["symbol"], raw_ob["bids"], raw_ob["asks"],
                source=raw_ob["source"], limit=lim,
            )
            if raw_ob.get("meta"):
                ob_res["meta"] = raw_ob["meta"]
            return _cache_set(cache_key, ob_res)

    dex_cfg = KNOWN_DEX_TOKENS.get(sym)
    skip_cex_ob = dex_cfg is not None and dex_cfg.get("source") == "GECKOTERMINAL"
    if is_crypto_symbol(sym) and not skip_cex_ob:
        spot_ob = None
        fut_ob = None
        f_spot = _HTTP_EXECUTOR.submit(_fetch_spot_orderbook, sym, lim)
        f_fut = _HTTP_EXECUTOR.submit(_fetch_futures_depth_walls, sym) if lim >= 100 else None
        try:
            spot_ob = f_spot.result()
        except Exception:
            spot_ob = None
        if f_fut is not None:
            try:
                fut_ob = f_fut.result()
            except Exception:
                fut_ob = None

        if spot_ob:
            spot_ob["bids"] = spot_ob["bids"][:lim]
            spot_ob["asks"] = spot_ob["asks"][:lim]
            if fut_ob:
                spot_ob["futuresWalls"] = {
                    "source": fut_ob["source"],
                    "bestBid": fut_ob["bestBid"],
                    "bestAsk": fut_ob["bestAsk"],
                    "totalBidUsd": fut_ob["totalBidUsd"],
                    "totalAskUsd": fut_ob["totalAskUsd"],
                    "bidWalls": fut_ob["bidWalls"],
                    "askWalls": fut_ob["askWalls"],
                    "bids": fut_ob["bids"][:lim],
                    "asks": fut_ob["asks"][:lim],
                }
            return _cache_set(cache_key, spot_ob)

        if fut_ob and fut_ob.get("rawBids") and fut_ob.get("rawAsks"):
            ob_res = _analyze_orderbook(sym, fut_ob["rawBids"], fut_ob["rawAsks"], source=fut_ob["source"], limit=lim)
            ob_res["futuresWalls"] = {
                "source": fut_ob["source"],
                "bestBid": fut_ob["bestBid"],
                "bestAsk": fut_ob["bestAsk"],
                "totalBidUsd": fut_ob["totalBidUsd"],
                "totalAskUsd": fut_ob["totalAskUsd"],
                "bidWalls": fut_ob["bidWalls"],
                "askWalls": fut_ob["askWalls"],
                "bids": fut_ob["bids"][:lim],
                "asks": fut_ob["asks"][:lim],
            }
            return _cache_set(cache_key, ob_res)

    # 3. Synthetic depth around latest candle price if non-crypto or offline
    kdata = get_klines(sym, "15m", 20)
    candles = kdata.get("candles") or []
    mid = candles[-1]["close"] if candles else 100.0
    step = max(mid * 0.0004, 0.0001)
    bids = [[round(mid - (i + 1) * step, 6), round(1.2 + (i % 9) * 1.8 + (15 if i % 12 == 0 else 0), 3)] for i in range(120)]
    asks = [[round(mid + (i + 1) * step, 6), round(1.1 + (i % 8) * 1.7 + (14 if i % 13 == 0 else 0), 3)] for i in range(120)]
    return _cache_set(cache_key, _analyze_orderbook(sym, bids, asks, source="SYNTHETIC", limit=lim))


def _detect_native_tick(bids: list, asks: list) -> float:
    """Detect smallest meaningful price increment present in the orderbook."""
    min_diff = None
    for side in (bids[:40], asks[:40]):
        for i in range(1, len(side)):
            d = abs(side[i][0] - side[i - 1][0])
            if d > 1e-10 and (min_diff is None or d < min_diff):
                min_diff = d
    if min_diff is None:
        return 0.01
    return round(min_diff, 8)


def _analyze_orderbook(symbol: str, bids: list, asks: list, source: str = "BINANCE", limit: int = 1000) -> dict:
    total_bid_qty = sum(b[1] for b in bids)
    total_ask_qty = sum(a[1] for a in asks)
    total_bid_usd = sum(b[0] * b[1] for b in bids)
    total_ask_usd = sum(a[0] * a[1] for a in asks)
    denom = total_bid_usd + total_ask_usd
    imbalance = ((total_bid_usd - total_ask_usd) / denom) if denom > 0 else 0.0

    top_bids = sorted(bids, key=lambda x: x[0] * x[1], reverse=True)[:16]
    top_asks = sorted(asks, key=lambda x: x[0] * x[1], reverse=True)[:16]

    best_bid = bids[0][0] if bids else 0.0
    best_ask = asks[0][0] if asks else 0.0
    spread = best_ask - best_bid if (best_ask and best_bid) else 0.0
    mid_price = ((best_bid + best_ask) / 2.0) if (best_bid and best_ask) else 0.0
    spread_pct = round((spread / mid_price) * 100.0, 4) if mid_price > 0 else 0.0
    avg_level_usd = (denom / max(1, len(bids) + len(asks))) if denom > 0 else 0.0
    whale_threshold = round(avg_level_usd * 3.5, 2)
    native_tick = _detect_native_tick(bids, asks)

    return {
        "symbol": symbol,
        "source": source,
        "nativeTick": native_tick,
        "bestBid": best_bid,
        "bestAsk": best_ask,
        "spread": round(spread, 8),
        "spreadPct": spread_pct,
        "whaleThreshold": whale_threshold,
        "totalBidQty": round(total_bid_qty, 4),
        "totalAskQty": round(total_ask_qty, 4),
        "totalBidUsd": round(total_bid_usd, 2),
        "totalAskUsd": round(total_ask_usd, 2),
        "imbalance": round(imbalance, 4),
        "bidWalls": [{"price": p, "qty": q, "usd": round(p * q, 2)} for p, q in top_bids],
        "askWalls": [{"price": p, "qty": q, "usd": round(p * q, 2)} for p, q in top_asks],
        "bids": bids[:limit],
        "asks": asks[:limit]
    }


# --- 3. Watchlist Live Tickers ---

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
    cache_key = f"watchlist_tickers:{db_path or ''}:{_db.WATCHLIST_VERSION}"
    cached = _cache_get(cache_key, _CACHE_TTL["tickers"])
    if cached:
        return cached

    wl = get_watchlist(db_path=db_path)
    pred_syms = [item["symbol"] for item in wl if is_prediction_symbol(item["symbol"])]
    pred_set = set(pred_syms)
    explicit_yahoo_syms = {
        item["symbol"] for item in wl
        if str(item.get("source") or "").upper() == "YAHOO"
    }
    binance_crypto_syms = [
        item["symbol"] for item in wl
        if item["symbol"] not in pred_set
        and not str(item.get("source") or "").upper().startswith("CUSTOM")
        and item["symbol"] not in explicit_yahoo_syms
        and (item["source"] == "BINANCE" or is_crypto_symbol(item["symbol"]))
        and item["symbol"] not in NON_BINANCE_CRYPTOS
    ]
    binance_map = {}

    def _fetch_binance_batch():
        if not binance_crypto_syms:
            return {}
        out = {}
        try:
            url = f"https://api.binance.com/api/v3/ticker/24hr?symbols={urllib.parse.quote(json.dumps(binance_crypto_syms, separators=(',', ':')))}"
            tickers_data = _http_get_json(url, timeout=5.0)
            if isinstance(tickers_data, list):
                for t in tickers_data:
                    s = t.get("symbol")
                    if s:
                        out[s] = {
                            "price": float(t.get("lastPrice") or 0.0),
                            "changePct": float(t.get("priceChangePercent") or 0.0),
                            "high24h": float(t.get("highPrice") or 0.0),
                            "low24h": float(t.get("lowPrice") or 0.0),
                            "volume24h": float(t.get("quoteVolume") or 0.0),
                        }
                return out
        except Exception:
            pass
        try:
            all_tickers = _http_get_json("https://api.binance.com/api/v3/ticker/24hr", timeout=5.0)
            if isinstance(all_tickers, list):
                sym_set = set(binance_crypto_syms)
                for t in all_tickers:
                    s = t.get("symbol")
                    if s in sym_set:
                        out[s] = {
                            "price": float(t.get("lastPrice") or 0.0),
                            "changePct": float(t.get("priceChangePercent") or 0.0),
                            "high24h": float(t.get("highPrice") or 0.0),
                            "low24h": float(t.get("lowPrice") or 0.0),
                            "volume24h": float(t.get("quoteVolume") or 0.0),
                        }
        except Exception:
            pass
        return out

    # Dispatch Binance batch + special DEX/Bybit cryptos concurrently
    dex_crypto_map = {}
    f_binance = _HTTP_EXECUTOR.submit(_fetch_binance_batch)
    dex_futures = {}
    for item in wl:
        sym = item["symbol"]
        if sym in ("VVVUSDT", "VVV", "VENICE"):
            dex_futures[sym] = _HTTP_EXECUTOR.submit(_fetch_bybit_single_quote, "VVVUSDT")
        elif sym in ("DIEMUSDT", "DIEM", "DIEMUSD"):
            diem_addr = KNOWN_DEX_TOKENS["DIEMUSDT"]["token_address"]
            dex_futures[sym] = _HTTP_EXECUTOR.submit(_fetch_dex_single_quote, diem_addr, sym)

    try:
        binance_map = f_binance.result()
    except Exception:
        binance_map = {}

    for sym, fut in dex_futures.items():
        try:
            q = fut.result()
            if q and q.get("price") is not None:
                dex_crypto_map[sym] = q
        except Exception:
            pass

    # Concurrently check Bybit fallback for missing cryptos and Yahoo for non-crypto assets
    missing_cryptos = [s for s in binance_crypto_syms if s not in binance_map and s not in dex_crypto_map]
    other_syms = [
        item["symbol"] for item in wl
        if item["symbol"] not in pred_set
        and item["symbol"] not in binance_map
        and item["symbol"] not in dex_crypto_map
        and not str(item.get("source") or "").upper().startswith("CUSTOM")
        and (item["symbol"] in explicit_yahoo_syms or item["symbol"] not in missing_cryptos)
    ]

    bybit_futs = {ms: _HTTP_EXECUTOR.submit(_fetch_bybit_single_quote, ms) for ms in missing_cryptos}
    pred_futs = {psym: _HTTP_EXECUTOR.submit(fetch_prediction_quote, psym) for psym in pred_syms}
    yahoo_fut = _HTTP_EXECUTOR.submit(_yf_get_quotes_batch, other_syms) if other_syms else None

    for ms, fut in bybit_futs.items():
        try:
            bq = fut.result()
            if bq and bq.get("price") is not None:
                dex_crypto_map[ms] = bq
        except Exception:
            pass

    yahoo_map = {}
    if yahoo_fut is not None:
        try:
            for yq in yahoo_fut.result() or []:
                if yq and yq.get("symbol") and yq.get("price") is not None:
                    yahoo_map[yq["symbol"]] = {
                        "symbol": yq["symbol"],
                        "price": yq["price"],
                        "changePct": yq.get("changePercent"),
                        "high24h": yq.get("high24h"),
                        "low24h": yq.get("low24h"),
                        "volume24h": yq.get("volume24h"),
                    }
        except Exception:
            pass

    pred_map = {}
    for psym, fut in pred_futs.items():
        try:
            pq = fut.result()
            if pq and pq.get("price") is not None:
                pred_map[psym] = pq
        except Exception:
            pass

    # Single batched SQLite query ONLY for unmatched symbols that actually have custom datasets
    custom_syms_set = _get_custom_symbols_cached(db_path=db_path)
    unmatched_syms = [
        item["symbol"] for item in wl
        if item["symbol"] in custom_syms_set
        and item["symbol"] not in binance_map
        and item["symbol"] not in dex_crypto_map
        and item["symbol"] not in yahoo_map
        and item["symbol"] not in pred_map
    ]
    custom_batch = get_custom_datasets_batch(unmatched_syms, db_path=db_path) if unmatched_syms else {}

    results = []
    for item in wl:
        sym = item["symbol"]
        if sym in pred_map:
            results.append({**item, **pred_map[sym], "symbol": sym})
        elif sym in binance_map:
            results.append({**item, **binance_map[sym], "symbol": sym})
        elif sym in dex_crypto_map:
            results.append({**item, **dex_crypto_map[sym], "symbol": sym})
        elif sym in yahoo_map:
            results.append({**item, **yahoo_map[sym], "symbol": sym})
        else:
            custom = custom_batch.get(sym)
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

    return _cache_set(cache_key, results)


# --- 4. CSV / JSON Custom Dataset Parser ---

def parse_imported_candles(raw_text: str, fmt: str = "auto") -> list:
    """
    Parses CSV or JSON OHLCV text into sorted [{time, open, high, low, close, volume}].
    Supports UNIX seconds, UNIX milliseconds, or ISO date strings (YYYY-MM-DD[ HH:MM:SS]).
    """
    text = (raw_text if isinstance(raw_text, str) else "").strip()
    if not text:
        raise ValueError("Empty dataset content")

    rows = []
    if fmt == "json" or text.startswith("[") or text.startswith("{"):
        parsed = json.loads(text)
        if isinstance(parsed, dict):
            parsed = parsed.get("candles") or parsed.get("data") or []
        if not isinstance(parsed, list):
            raise ValueError("JSON dataset must be an array of candles")
        for item in parsed:
            if isinstance(item, list) and len(item) >= 5:
                try:
                    rows.append({
                        "time": _parse_timestamp(item[0]),
                        "open": float(item[1]),
                        "high": float(item[2]),
                        "low": float(item[3]),
                        "close": float(item[4]),
                        "volume": float(item[5]) if (len(item) > 5 and item[5] is not None) else 0.0
                    })
                except (ValueError, TypeError):
                    continue
            elif isinstance(item, dict):
                t_val = item.get("time") if "time" in item else (item.get("timestamp") if "timestamp" in item else (item.get("date") or item.get("Date")))
                o_raw = item.get("open") if "open" in item else item.get("Open")
                h_raw = item.get("high") if "high" in item else item.get("High")
                l_raw = item.get("low") if "low" in item else item.get("Low")
                c_raw = item.get("close") if "close" in item else item.get("Close")
                v_raw = item.get("volume") if "volume" in item else item.get("Volume", 0.0)
                if None in (o_raw, h_raw, l_raw, c_raw):
                    continue
                try:
                    rows.append({
                        "time": _parse_timestamp(t_val),
                        "open": float(o_raw),
                        "high": float(h_raw),
                        "low": float(l_raw),
                        "close": float(c_raw),
                        "volume": float(0.0 if v_raw is None else v_raw)
                    })
                except (ValueError, TypeError):
                    continue
    else:
        reader = csv.reader(io.StringIO(text))
        header = None
        for line in reader:
            if not line or all(not c.strip() for c in line):
                continue
            first = line[0].strip()
            is_iso_date = bool(re.match(r"^\d{4}[-/]\d{2}[-/]\d{2}", first))
            if header is None and not is_iso_date and any(ch.isalpha() for ch in first):
                header = [c.strip().lower() for c in line]
                continue
            if header:
                row_map = {header[i]: line[i].strip() for i in range(min(len(header), len(line)))}
                t_val = next((row_map[k] for k in ("time", "timestamp", "date", "datetime") if k in row_map), line[0] if line else None)
                o_val = row_map.get("open") if "open" in row_map else (line[1] if len(line) > 1 else "")
                h_val = row_map.get("high") if "high" in row_map else (line[2] if len(line) > 2 else "")
                l_val = row_map.get("low") if "low" in row_map else (line[3] if len(line) > 3 else "")
                c_val = row_map.get("close") if "close" in row_map else (line[4] if len(line) > 4 else "")
                v_val = row_map.get("volume") if "volume" in row_map else (row_map.get("vol") if "vol" in row_map else (line[5] if len(line) > 5 else "0"))
                if "" in (o_val, h_val, l_val, c_val):
                    continue
                try:
                    rows.append({
                        "time": _parse_timestamp(t_val),
                        "open": float(o_val),
                        "high": float(h_val),
                        "low": float(l_val),
                        "close": float(c_val),
                        "volume": float(v_val or 0.0)
                    })
                except (ValueError, TypeError):
                    continue
            else:
                if len(line) >= 5:
                    try:
                        rows.append({
                            "time": _parse_timestamp(line[0]),
                            "open": float(line[1]),
                            "high": float(line[2]),
                            "low": float(line[3]),
                            "close": float(line[4]),
                            "volume": float(line[5]) if (len(line) > 5 and line[5].strip()) else 0.0
                        })
                    except (ValueError, TypeError):
                        continue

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
    if not s:
        return 0
    try:
        num = float(s)
        if num > 1e11:
            return int(num // 1000)
        return int(num)
    except ValueError:
        pass

    try:
        iso_s = s[:-1] + "+00:00" if s.endswith("Z") else s
        dt = datetime.fromisoformat(iso_s)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return int(dt.timestamp())
    except ValueError:
        pass

    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%dT%H:%M:%SZ", "%Y-%m-%d", "%Y/%m/%d %H:%M:%S", "%Y/%m/%d"):
        try:
            dt = datetime.strptime(s, fmt).replace(tzinfo=timezone.utc)
            return int(dt.timestamp())
        except ValueError:
            continue
    return 0


# --- Crypto Derivatives Metrics (Binance Futures & Fallback) ---

_FUTURES_PERIOD_MAP = {
    "1m": "5m", "3m": "5m", "5m": "5m", "15m": "15m", "30m": "30m", "45m": "15m",
    "1h": "1h", "2h": "2h", "3h": "1h", "4h": "4h", "6h": "6h", "12h": "12h",
    "1d": "1d", "1D": "1d", "3d": "1d", "3D": "1d", "5d": "1d", "5D": "1d",
    "1w": "1d", "1W": "1d", "2w": "1d", "2W": "1d",
    "1M": "1d", "3M": "1d", "6M": "1d", "1y": "1d", "1Y": "1d",
}


def get_futures_metrics(symbol: str = "BTCUSDT", metric: str = "all", interval: str = "1h", limit: int = 100) -> dict:
    """
    Fetch crypto derivatives metrics (Funding Rate, Open Interest, Long/Short Ratio)
    from Binance Futures, or produce synthetic realistic estimates if offline / non-crypto.
    """
    raw_sym = (symbol or "BTCUSDT").upper().strip()
    symbol = SYMBOL_ALIASES.get(raw_sym, raw_sym)
    limit = max(10, min(500, int(limit)))
    cache_key = f"futures:{symbol}:{metric}:{interval}:{limit}"
    cached = _cache_get(cache_key, ttl=30.0)
    if cached:
        return cached

    period = _FUTURES_PERIOD_MAP.get(interval, _FUTURES_PERIOD_MAP.get(interval.lower(), "1h"))
    step_sec = _INTERVAL_SEC_MAP.get(interval, _INTERVAL_SEC_MAP.get(interval.lower(), 3600))

    now_ts = int(time.time())
    crypto = is_crypto_symbol(symbol) and symbol not in NON_BINANCE_CRYPTOS
    result = {"symbol": symbol, "source": "BINANCE_FUTURES" if crypto else "SYNTHETIC_ESTIMATE", "interval": interval}
    quoted_sym = urllib.parse.quote(symbol, safe="")

    def _fetch_fr():
        try:
            url = f"https://fapi.binance.com/fapi/v1/fundingRate?symbol={quoted_sym}&limit={limit}"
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
            url = f"https://fapi.binance.com/futures/data/openInterestHist?symbol={quoted_sym}&period={period}&limit={limit}"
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
            url = f"https://fapi.binance.com/futures/data/topLongShortAccountRatio?symbol={quoted_sym}&period={period}&limit={limit}"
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
    if crypto:
        if len(tasks) > 1:
            future_to_key = {_HTTP_EXECUTOR.submit(fn): k for k, fn in tasks.items()}
            for fut, k in future_to_key.items():
                try:
                    fetched[k] = fut.result()
                except Exception:
                    fetched[k] = []
        elif len(tasks) == 1:
            k = next(iter(tasks.keys()))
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


_BTC_LTH_LOCK = threading.Lock()
_FUNDAMENTALS_LOCK = threading.Lock()
_MACRO_BUFFETT_LOCK = threading.Lock()
_ONCHAIN_LTH_CACHE_KEY = "btc_lth_daily_v1"
_ONCHAIN_LTH_TTL_SEC = 12 * 3600  # 12h SQLite TTL -> max ~2 refreshes/day (under 15/day free limit)


def _fetch_bgeometrics_lth_daily() -> list:
    """Fetch raw daily BTC LTH supply, circulating supply, and daily BTC issuance from BGeometrics."""
    return _api_fetch_live_bgeometrics()


def _load_snapshot_btc_lth_daily():
    snap = _api_load_btc_lth_snapshot()
    if snap and snap.get("points"):
        return {"points": snap["points"], "updatedAt": snap["updatedAt"]}
    return None


def get_btc_lth_inflation(force_refresh: bool = False, smooth_days: int = 365, db_path: str = None, allow_snapshot: bool = True, nominal_sma_days: int = 7) -> dict:
    """Return cached or freshly fetched BTC Long-Term Holder Market Inflation Rate daily dataset."""
    smooth_w = max(7, min(730, int(smooth_days or 365)))
    nom_w = max(1, min(90, int(nominal_sma_days or 7)))
    mem_key = f"btc_lth_raw_v1:{db_path or 'default'}"

    now_ts = int(time.time())
    if not force_refresh:
        mem_cached = _cache_get(mem_key, ttl=300.0)
        if mem_cached and mem_cached.get("points"):
            computed = compute_btc_lth_inflation_metrics(mem_cached["points"], smooth_days=smooth_w, nominal_sma_days=nom_w)
            return {
                "ok": True,
                "symbol": "BTC",
                "source": mem_cached.get("source", "BGEOMETRICS_CACHE"),
                "stale": bool(mem_cached.get("stale", False)),
                "updatedAt": mem_cached.get("updatedAt", now_ts),
                "smoothDays": smooth_w,
                "count": len(computed["points"]),
                "summary": computed["summary"],
                "points": computed["points"],
            }

    with _BTC_LTH_LOCK:
        db_cached = _db.get_onchain_cache(_ONCHAIN_LTH_CACHE_KEY, db_path=db_path)
        if not force_refresh and db_cached:
            age = now_ts - int(db_cached.get("updatedTs", 0))
            pts = (db_cached.get("payload") or {}).get("points") or []
            if pts and age < _ONCHAIN_LTH_TTL_SEC:
                entry = {"points": pts, "source": "BGEOMETRICS_CACHE", "stale": False, "updatedAt": db_cached["updatedTs"]}
                _cache_set(mem_key, entry)
                computed = compute_btc_lth_inflation_metrics(pts, smooth_days=smooth_w, nominal_sma_days=nom_w)
                return {
                    "ok": True,
                    "symbol": "BTC",
                    "source": "BGEOMETRICS_CACHE",
                    "stale": False,
                    "updatedAt": db_cached["updatedTs"],
                    "smoothDays": smooth_w,
                    "count": len(computed["points"]),
                    "summary": computed["summary"],
                    "points": computed["points"],
                }

        try:
            fresh_pts = _fetch_bgeometrics_lth_daily()
            _db.set_onchain_cache(
                _ONCHAIN_LTH_CACHE_KEY,
                {"points": fresh_pts},
                source="BGEOMETRICS",
                updated_ts=now_ts,
                db_path=db_path,
            )
            entry = {"points": fresh_pts, "source": "BGEOMETRICS", "stale": False, "updatedAt": now_ts}
            _cache_set(mem_key, entry)
            computed = compute_btc_lth_inflation_metrics(fresh_pts, smooth_days=smooth_w, nominal_sma_days=nom_w)
            return {
                "ok": True,
                "symbol": "BTC",
                "source": "BGEOMETRICS",
                "stale": False,
                "updatedAt": now_ts,
                "smoothDays": smooth_w,
                "count": len(computed["points"]),
                "summary": computed["summary"],
                "points": computed["points"],
            }
        except Exception as exc:
            if db_cached and (db_cached.get("payload") or {}).get("points"):
                stale_pts = db_cached["payload"]["points"]
                entry = {"points": stale_pts, "source": "BGEOMETRICS_STALE_CACHE", "stale": True, "updatedAt": db_cached["updatedTs"]}
                _cache_set(mem_key, entry)
                computed = compute_btc_lth_inflation_metrics(stale_pts, smooth_days=smooth_w, nominal_sma_days=nom_w)
                return {
                    "ok": True,
                    "symbol": "BTC",
                    "source": "BGEOMETRICS_STALE_CACHE",
                    "stale": True,
                    "updatedAt": db_cached["updatedTs"],
                    "smoothDays": smooth_w,
                    "count": len(computed["points"]),
                    "summary": computed["summary"],
                    "points": computed["points"],
                    "warning": str(exc),
                }
            if allow_snapshot:
                snap = _load_snapshot_btc_lth_daily()
                if snap and snap.get("points"):
                    snap_pts = snap["points"]
                    entry = {"points": snap_pts, "source": "BGEOMETRICS_SNAPSHOT", "stale": True, "updatedAt": snap["updatedAt"]}
                    _cache_set(mem_key, entry)
                    computed = compute_btc_lth_inflation_metrics(snap_pts, smooth_days=smooth_w, nominal_sma_days=nom_w)
                    return {
                        "ok": True,
                        "symbol": "BTC",
                        "source": "BGEOMETRICS_SNAPSHOT",
                        "stale": True,
                        "updatedAt": snap["updatedAt"],
                        "smoothDays": smooth_w,
                        "count": len(computed["points"]),
                        "summary": computed["summary"],
                        "points": computed["points"],
                        "warning": str(exc),
                    }
            return {
                "ok": False,
                "symbol": "BTC",
                "source": "UNAVAILABLE",
                "stale": False,
                "updatedAt": now_ts,
                "smoothDays": smooth_w,
                "count": 0,
                "summary": None,
                "points": [],
                "error": str(exc),
            }


_STOCK_FUND_TTL_SEC = 6 * 3600
_MACRO_BUFFETT_TTL_SEC = 12 * 3600


def get_stock_fundamentals(
    symbol: str,
    force_refresh: bool = False,
    db_path: str = None,
    allow_snapshot: bool = True,
) -> dict:
    """Return cached or freshly fetched stock fundamentals & Buffett valuation metrics."""
    sym = (symbol or "").upper().strip()
    now_ts = int(time.time())
    mem_key = f"stock_fund_v1:{sym}:{db_path or 'default'}"
    db_key = f"stock_fund_v1:{sym}"

    if not force_refresh:
        mem_cached = _cache_get(mem_key, ttl=1800.0)
        if mem_cached and mem_cached.get("ok"):
            return mem_cached

    with _FUNDAMENTALS_LOCK:
        db_cached = _db.get_onchain_cache(db_key, db_path=db_path)
        if not force_refresh and db_cached:
            age = now_ts - int(db_cached.get("updatedTs", 0))
            payload = db_cached.get("payload") or {}
            if payload.get("ok") and age < _STOCK_FUND_TTL_SEC:
                res = dict(payload)
                res["stale"] = False
                res["source"] = payload.get("source") or "YAHOO_FUNDAMENTALS_CACHE"
                _cache_set(mem_key, res)
                return res

        try:
            fresh = _yf_get_stock_fundamentals(sym, force_refresh=force_refresh, allow_snapshot=False)
            if fresh.get("ok") and fresh.get("source") not in ("UNAVAILABLE",):
                if fresh.get("isEquity") and not fresh.get("stale"):
                    _db.set_onchain_cache(
                        db_key,
                        fresh,
                        source=fresh.get("source", "YAHOO_FUNDAMENTALS"),
                        updated_ts=now_ts,
                        db_path=db_path,
                    )
                _cache_set(mem_key, fresh)
                return fresh
            raise RuntimeError(fresh.get("error") or "Fundamentals unavailable")
        except Exception as exc:
            if db_cached and (db_cached.get("payload") or {}).get("ok"):
                stale = dict(db_cached["payload"])
                stale["stale"] = True
                stale["source"] = "YAHOO_FUNDAMENTALS_STALE_CACHE"
                stale["warning"] = str(exc)
                _cache_set(mem_key, stale)
                return stale
            if allow_snapshot:
                snap = _load_fundamentals_snapshot()
                s_entry = (snap.get("stocks") or {}).get(sym)
                if isinstance(s_entry, dict):
                    out = dict(s_entry)
                    out["ok"] = True
                    out["stale"] = True
                    out["source"] = "FUNDAMENTALS_SNAPSHOT"
                    out["warning"] = str(exc)
                    _cache_set(mem_key, out)
                    return out
            return {
                "ok": False,
                "symbol": sym,
                "isEquity": True,
                "source": "UNAVAILABLE",
                "stale": False,
                "updatedAt": now_ts,
                "points": [],
                "trailingMultiples": [],
                "current": None,
                "error": str(exc),
            }


def get_macro_buffett_indicator(
    force_refresh: bool = False,
    db_path: str = None,
    allow_snapshot: bool = True,
) -> dict:
    """Return cached or freshly fetched US Macro Buffett Indicator (Market Cap / GDP %)."""
    now_ts = int(time.time())
    mem_key = f"macro_buffett_us_v1:{db_path or 'default'}"
    db_key = "macro_buffett_us_v1"

    if not force_refresh:
        mem_cached = _cache_get(mem_key, ttl=1800.0)
        if mem_cached and mem_cached.get("ok") and mem_cached.get("points"):
            return mem_cached

    with _MACRO_BUFFETT_LOCK:
        db_cached = _db.get_onchain_cache(db_key, db_path=db_path)
        if not force_refresh and db_cached:
            age = now_ts - int(db_cached.get("updatedTs", 0))
            payload = db_cached.get("payload") or {}
            if payload.get("ok") and payload.get("points") and age < _MACRO_BUFFETT_TTL_SEC:
                res = dict(payload)
                res["stale"] = False
                res["source"] = payload.get("source") or "WILSHIRE5000_CACHE"
                _cache_set(mem_key, res)
                return res

        try:
            fresh = _yf_get_macro_buffett(force_refresh=force_refresh, allow_snapshot=False)
            if fresh.get("ok") and fresh.get("points"):
                if not fresh.get("stale"):
                    _db.set_onchain_cache(
                        db_key,
                        fresh,
                        source=fresh.get("source", "WILSHIRE5000_WORLDBANK"),
                        updated_ts=now_ts,
                        db_path=db_path,
                    )
                _cache_set(mem_key, fresh)
                return fresh
            raise RuntimeError(fresh.get("error") or "Macro Buffett unavailable")
        except Exception as exc:
            if db_cached and (db_cached.get("payload") or {}).get("points"):
                stale = dict(db_cached["payload"])
                stale["stale"] = True
                stale["source"] = "MACRO_BUFFETT_STALE_CACHE"
                stale["warning"] = str(exc)
                _cache_set(mem_key, stale)
                return stale
            if allow_snapshot:
                snap = _load_fundamentals_snapshot()
                m_entry = snap.get("macro_buffett")
                if isinstance(m_entry, dict) and m_entry.get("points"):
                    out = dict(m_entry)
                    out["ok"] = True
                    out["stale"] = True
                    out["source"] = "MACRO_BUFFETT_SNAPSHOT"
                    out["warning"] = str(exc)
                    _cache_set(mem_key, out)
                    return out
            return {
                "ok": False,
                "symbol": "US_MACRO_BUFFETT",
                "source": "UNAVAILABLE",
                "stale": False,
                "updatedAt": now_ts,
                "count": 0,
                "summary": None,
                "points": [],
                "error": str(exc),
            }
