"""
Vercel Serverless Function: Yahoo Finance Proxy
Handles:
1. /api/yahoo?symbol=AAPL&interval=1d&range=6mo[&period2=1700000000] -> {"candles": [[t, o, h, l, c, v], ...], "meta": {...}}
2. /api/yahoo?quote=AAPL,QQQ,NVDA,... -> [{"symbol": "AAPL", "price": 224.5, "changePercent": 1.2, ...}, ...]
Zero external dependencies (Python stdlib urllib only).
"""

import http.client
import http.cookiejar
import json
import math
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request
import threading
from datetime import datetime, timedelta, timezone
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


def _is_valid_symbol(sym: str) -> bool:
    return bool(sym and ".." not in sym and SYMBOL_REGEX.match(sym))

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

    is_dict = isinstance(candles[0], dict)
    raw_int = _normalize_interval(interval)
    min_step = _YF_MIN_AVG_STEP.get(raw_int)
    if min_step is None:
        return candles

    if is_dict:
        base_step = estimate_base_step([[c["time"]] for c in candles])
    else:
        base_step = estimate_base_step(candles)
    if base_step >= min_step:
        return candles

    groups = {}
    order = []
    for c in candles:
        t = c["time"] if is_dict else c[0]
        key = _yf_bucket_key(t, raw_int)
        if key is None:
            return candles
        if key not in groups:
            groups[key] = []
            order.append(key)
        groups[key].append(c)

    agg = []
    for key in order:
        chunk = groups[key]
        first_t = chunk[0]["time"] if is_dict else chunk[0][0]
        bar_time = key if (raw_int.lower() in ("30m", "45m") and isinstance(key, int)) else first_t
        if is_dict:
            agg.append({
                "time": bar_time,
                "open": chunk[0]["open"],
                "high": max(x["high"] for x in chunk),
                "low": min(x["low"] for x in chunk),
                "close": chunk[-1]["close"],
                "volume": round(sum(x.get("volume", 0) for x in chunk), 2),
            })
        else:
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

    encoded_sym = urllib.parse.quote(sym, safe="")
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


_NBG_LOCK = threading.Lock()
_NBG_DATE_CACHE = {}
_NBG_LATEST_TTL = 60.0
_NBG_HIST_TTL = 86400.0
_NBG_TLS_LOCAL = threading.local()
_NBG_OPEN_CONNS = set()
_NBG_OPEN_CONNS_LOCK = threading.Lock()


def _close_all_nbg_conns():
    with _NBG_OPEN_CONNS_LOCK:
        conns = list(_NBG_OPEN_CONNS)
        _NBG_OPEN_CONNS.clear()
    for c in conns:
        try:
            c.close()
        except Exception:
            pass


import atexit as _atexit
_atexit.register(_close_all_nbg_conns)


def _nbg_http_get_json(path_and_query: str, timeout: float = 6.0):
    """Fetch NBG JSON using a thread-local HTTPSConnection keep-alive pool."""
    conn = getattr(_NBG_TLS_LOCAL, "conn", None)
    for attempt in range(2):
        try:
            if conn is None:
                conn = http.client.HTTPSConnection("nbg.gov.ge", 443, timeout=timeout, context=_get_ssl_context())
                _NBG_TLS_LOCAL.conn = conn
                with _NBG_OPEN_CONNS_LOCK:
                    _NBG_OPEN_CONNS.add(conn)
            conn.request("GET", path_and_query, headers={"Host": "nbg.gov.ge", "User-Agent": HEADERS["User-Agent"], "Accept": "application/json", "Connection": "keep-alive"})
            resp = conn.getresponse()
            raw = resp.read()
            if resp.status >= 400:
                raise urllib.error.HTTPError(f"https://nbg.gov.ge{path_and_query}", resp.status, resp.reason, resp.headers, None)
            return json.loads(raw.decode("utf-8"))
        except Exception:
            try:
                if conn is not None:
                    conn.close()
                    with _NBG_OPEN_CONNS_LOCK:
                        _NBG_OPEN_CONNS.discard(conn)
            except Exception:
                pass
            _NBG_TLS_LOCAL.conn = None
            conn = None
            if attempt == 1:
                raise
    return None


def _parse_gel_symbol(symbol: str):
    """Return (base_code, is_inverse) if symbol is a Georgian Lari FX pair, else None."""
    sym = (symbol or "").upper().strip()
    if sym == "GEL=X":
        return ("USD", False)
    if not sym.endswith("=X") or len(sym) != 8:
        return None
    pair = sym[:-2]
    if pair == "GELGEL":
        return None
    if pair.startswith("GEL"):
        return (pair[3:], True)
    if pair.endswith("GEL"):
        return (pair[:-3], False)
    return None


def _fetch_nbg_date_map(date_str: str = None) -> dict:
    """Fetch official National Bank of Georgia currency rates for a date (or latest)."""
    today_str = datetime.now(timezone.utc).date().isoformat()
    cache_key = date_str if date_str else "_latest"
    ttl = _NBG_LATEST_TTL if (not date_str or date_str >= today_str) else _NBG_HIST_TTL

    with _NBG_LOCK:
        cached = _NBG_DATE_CACHE.get(cache_key)
        if cached and (time.time() - cached["ts"]) < ttl:
            return cached["data"]

    path_q = "/gw/api/ct/monetarypolicy/currencies/en/json/"
    if date_str:
        path_q += f"?date={urllib.parse.quote(date_str, safe='')}"

    try:
        payload = _nbg_http_get_json(path_q, timeout=6.0)
        if isinstance(payload, list) and payload and isinstance(payload[0], dict):
            currencies = payload[0].get("currencies") or []
            parsed = {}
            top_date = str(payload[0].get("date") or "")[:10]
            for c in currencies:
                code = str(c.get("code") or "").upper().strip()
                rate = c.get("rate")
                if not code or rate is None:
                    continue
                parsed[code] = {
                    "quantity": int(c.get("quantity") or 1),
                    "rate": float(rate),
                    "diff": float(c.get("diff") or 0.0),
                    "validFrom": str(c.get("validFromDate") or top_date)[:10],
                }
            if parsed:
                with _NBG_LOCK:
                    if len(_NBG_DATE_CACHE) > 2000:
                        for k in list(_NBG_DATE_CACHE.keys())[:400]:
                            _NBG_DATE_CACHE.pop(k, None)
                    _NBG_DATE_CACHE[cache_key] = {"ts": time.time(), "data": parsed}
                return parsed
    except Exception:
        pass

    return cached["data"] if cached else {}


def _nbg_quote_entry(sym: str, nbg_map: dict):
    """Build a quote payload for a GEL pair from an NBG currency map."""
    parsed = _parse_gel_symbol(sym)
    if not parsed or not nbg_map:
        return None
    code, is_inverse = parsed
    entry = nbg_map.get(code)
    if not entry:
        return None
    rate = entry["rate"]
    diff = entry["diff"]
    qty = max(1, entry["quantity"])
    prev_rate = rate - diff
    if is_inverse:
        unit_rate = rate / qty
        prev_unit = prev_rate / qty
        if unit_rate <= 0:
            return None
        price = round(1.0 / unit_rate, 4)
        prev_price = (1.0 / prev_unit) if prev_unit > 0 else price
        chg = round(((1.0 / unit_rate) - prev_price) / prev_price * 100.0, 2) if prev_price > 0 else 0.0
    else:
        price = round(rate, 4)
        chg = round((diff / prev_rate) * 100.0, 2) if prev_rate > 0 else 0.0
    return {
        "symbol": sym.upper().strip(),
        "price": price,
        "changePercent": chg,
        "high24h": None,
        "low24h": None,
        "volume24h": None,
    }


def _extract_yahoo_raw_candles(data: dict, period2: int = None) -> tuple:
    chart_obj = data.get("chart") or {}
    res_list = chart_obj.get("result") or []
    if not res_list:
        return [], {}, chart_obj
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

    if len(candles) > 1 and candles[-1][5] == 0.0 and candles[-1][1] == candles[-1][2] == candles[-1][3] == candles[-1][4]:
        candles.pop()
    return candles, meta, chart_obj


def _fetch_nbg_history_maps(end_ts: int = None, cal_days: int = 180) -> list:
    """Fetch chronological [(valid_date_str, nbg_map), ...] over the requested window."""
    if end_ts is not None:
        end_dt = datetime.fromtimestamp(int(end_ts), tz=timezone.utc).date() - timedelta(days=1)
    else:
        end_dt = datetime.now(timezone.utc).date()

    date_strs = []
    for i in range(cal_days - 1, -1, -1):
        d = end_dt - timedelta(days=i)
        if d.weekday() < 5 or i == 0:
            date_strs.append(d.isoformat())

    with ThreadPoolExecutor(max_workers=min(24, max(1, len(date_strs)))) as executor:
        maps = list(executor.map(_fetch_nbg_date_map, date_strs))

    deduped = {}
    for req_date, m in zip(date_strs, maps):
        if not m:
            continue
        usd_entry = m.get("USD")
        valid_date = (usd_entry.get("validFrom") if usd_entry else None) or req_date
        if len(valid_date) != 10:
            valid_date = req_date
        deduped[valid_date] = m

    return sorted(deduped.items(), key=lambda x: x[0])


def _build_nbg_daily_candles(code: str, is_inverse: bool, interval: str, period2: int = None, cal_days: int = None) -> list:
    norm_int = _normalize_interval(interval)
    if cal_days is None:
        cal_days = 270 if norm_int in ("1w", "1W", "2w", "2W", "1M", "3M", "6M", "1y", "1Y") else 180

    history = _fetch_nbg_history_maps(end_ts=period2, cal_days=cal_days)
    candles = []
    prev_val = None
    for valid_date, nbg_map in history:
        entry = nbg_map.get(code)
        if not entry or entry["rate"] <= 0:
            continue
        ts_sec = int(datetime.strptime(valid_date, "%Y-%m-%d").replace(tzinfo=timezone.utc).timestamp())
        if period2 is not None and ts_sec >= int(period2):
            continue
        rate = entry["rate"]
        qty = max(1, entry["quantity"])
        if is_inverse:
            val = 1.0 / (rate / qty)
        else:
            val = rate
        if prev_val is None:
            prev_rate = rate - entry["diff"]
            if prev_rate > 0:
                prev_val = (1.0 / (prev_rate / qty)) if is_inverse else prev_rate
            else:
                prev_val = val
        o = round(prev_val, 6)
        c = round(val, 6)
        h = round(max(o, c), 6)
        l = round(min(o, c), 6)
        candles.append([ts_sec, o, h, l, c, 0.0])
        prev_val = val

    return aggregate_yahoo_candles(candles, norm_int)


def _get_gel_klines_data(
    symbol: str,
    interval: str = "1d",
    range_param: str = None,
    period2: int = None,
) -> dict:
    parsed = _parse_gel_symbol(symbol)
    code, is_inverse = parsed
    norm_int = _normalize_interval(interval)
    daily_or_higher = norm_int in ("1d", "3d", "3D", "5d", "5D", "1w", "1W", "2w", "2W", "1M", "3M", "6M", "1y", "1Y")
    meta_currency = "USD" if is_inverse else "GEL"

    if daily_or_higher:
        candles = _build_nbg_daily_candles(code, is_inverse, interval, period2=period2)
        if candles:
            return {
                "candles": candles,
                "meta": {"symbol": symbol.upper().strip(), "currency": meta_currency, "source": "NBG"},
            }

    # Intraday: try accurate cross-rate via Yahoo USD/{code} ({code}=X) * NBG USD/GEL
    nbg_latest = _fetch_nbg_date_map(None)
    if code != "USD" and code in nbg_latest and "USD" in nbg_latest:
        try:
            cross_data = _fetch_yahoo_chart(f"{code}=X", interval, range_param, period2=period2)
            raw_cross, _, _ = _extract_yahoo_raw_candles(cross_data, period2=period2)
            if len(raw_cross) >= 25:
                unique_dates = sorted({
                    datetime.fromtimestamp(c[0], tz=timezone.utc).date().isoformat()
                    for c in raw_cross
                })
                # Fetch NBG USD/GEL rates for covered dates (cached across symbols)
                target_dates = unique_dates[-185:]
                with ThreadPoolExecutor(max_workers=min(24, max(1, len(target_dates)))) as executor:
                    date_maps = list(executor.map(_fetch_nbg_date_map, target_dates))
                usd_gel_by_date = {}
                for d_str, dm in zip(target_dates, date_maps):
                    if dm and dm.get("USD"):
                        usd_gel_by_date[d_str] = dm["USD"]["rate"]
                fallback_usd_gel = nbg_latest["USD"]["rate"]
                qty = max(1, nbg_latest[code]["quantity"])
                synth_candles = []
                last_usd_gel = fallback_usd_gel
                for ts, o, h, l, c, v in raw_cross:
                    if min(o, h, l, c) <= 0:
                        continue
                    d_str = datetime.fromtimestamp(ts, tz=timezone.utc).date().isoformat()
                    if d_str in usd_gel_by_date:
                        last_usd_gel = usd_gel_by_date[d_str]
                    usd_gel = usd_gel_by_date.get(d_str, last_usd_gel)
                    if is_inverse:
                        co = round((o / qty) / usd_gel, 6)
                        cc = round((c / qty) / usd_gel, 6)
                        ch = round((h / qty) / usd_gel, 6)
                        cl = round((l / qty) / usd_gel, 6)
                    else:
                        co = round((usd_gel / o) * qty, 6)
                        cc = round((usd_gel / c) * qty, 6)
                        ch = round((usd_gel / l) * qty, 6)
                        cl = round((usd_gel / h) * qty, 6)
                    synth_candles.append([ts, co, max(co, cc, ch), min(co, cc, cl), cc, v])
                synth_candles = aggregate_yahoo_candles(synth_candles, norm_int)
                if synth_candles:
                    return {
                        "candles": synth_candles,
                        "meta": {"symbol": symbol.upper().strip(), "currency": meta_currency, "source": "NBG_CROSS"},
                    }
        except Exception:
            pass

    # Direct Yahoo intraday fallback (e.g. USDGEL=X) enriched with NBG daily history
    yf_candles = []
    meta = {"symbol": symbol.upper().strip(), "currency": meta_currency, "source": "NBG"}
    try:
        yf_data = _fetch_yahoo_chart(symbol, interval, range_param, period2=period2)
        yf_candles, yf_meta, _ = _extract_yahoo_raw_candles(yf_data, period2=period2)
        if yf_meta:
            meta = yf_meta
        yf_candles = aggregate_yahoo_candles(yf_candles, norm_int)
    except Exception:
        yf_candles = []

    if len(yf_candles) < 30:
        cutoff_p2 = yf_candles[0][0] if yf_candles else period2
        hist_daily = _build_nbg_daily_candles(code, is_inverse, "1d", period2=cutoff_p2, cal_days=120)
        combined = hist_daily + yf_candles
        if combined:
            return {"candles": combined, "meta": meta}

    if yf_candles:
        return {"candles": yf_candles, "meta": meta}
    if period2 is not None:
        return {"candles": [], "meta": meta}
    raise ValueError(f"No data for GEL symbol {symbol}")


def get_klines_data(
    symbol: str,
    interval: str = "1d",
    range_param: str = None,
    period2: int = None,
) -> dict:
    if _parse_gel_symbol(symbol) is not None:
        return _get_gel_klines_data(symbol, interval=interval, range_param=range_param, period2=period2)

    try:
        data = _fetch_yahoo_chart(symbol, interval, range_param, period2=period2)
    except Exception:
        if period2 is not None:
            return {"candles": [], "meta": {}}
        raise

    candles, meta, chart_obj = _extract_yahoo_raw_candles(data, period2=period2)
    if not candles and not (chart_obj.get("result") or []):
        if period2 is not None:
            return {"candles": [], "meta": {}}
        error_msg = (chart_obj.get("error") or {}).get("description") or f"No data for symbol {symbol}"
        raise ValueError(error_msg)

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
    if _parse_gel_symbol(sym) is not None:
        nbg_q = _nbg_quote_entry(sym, _fetch_nbg_date_map(None))
        if nbg_q is not None:
            return nbg_q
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
    has_gel = any(_parse_gel_symbol(s) is not None for s in symbols)
    nbg_map = _fetch_nbg_date_map(None) if has_gel else {}

    out = [None] * len(symbols)
    fallback_indices = []
    for idx, sym in enumerate(symbols):
        if nbg_map:
            nbg_q = _nbg_quote_entry(sym, nbg_map)
            if nbg_q is not None:
                out[idx] = nbg_q
                continue
        fallback_indices.append(idx)

    if fallback_indices:
        fallback_syms = [symbols[i] for i in fallback_indices]
        with ThreadPoolExecutor(max_workers=min(16, len(fallback_syms))) as executor:
            fetched = list(executor.map(get_single_quote, fallback_syms))
        for idx, val in zip(fallback_indices, fetched):
            out[idx] = val
    return out


# --- Stock Fundamentals, Cross-Currency Normalization & Macro Buffett Indicator ---

_FUND_CACHE_LOCK = threading.Lock()
_FUND_CACHE = {}
_FUND_CACHE_TTL = 6 * 3600.0  # 6 hours

_CRUMB_LOCK = threading.Lock()
_CRUMB_STATE = {"opener": None, "crumb": None, "ts": 0.0}
_CRUMB_TTL = 1800.0

_FX_CACHE_LOCK = threading.Lock()
_FX_CACHE = {}
_FX_CACHE_TTL = 3600.0

_STATIC_USD_RATES = {
    "USD": 1.0,
    "GBP": 1.28,
    "EUR": 1.08,
    "GEL": 0.37,
    "CNY": 0.138,
    "RMB": 0.138,
    "HKD": 0.128,
    "JPY": 0.0065,
    "CHF": 1.13,
    "CAD": 0.72,
    "AUD": 0.65,
    "TWD": 0.031,
    "KRW": 0.00072,
    "INR": 0.0118,
    "DKK": 0.145,
}


def _currency_to_major_and_unit(curr: str):
    """Return (major_iso_currency, unit_per_major) where GBp -> ('GBP', 100.0)."""
    c = (curr or "USD").strip()
    if c == "GBp":
        return ("GBP", 100.0)
    if c == "ZAc":
        return ("ZAR", 100.0)
    if c == "ILA":
        return ("ILS", 100.0)
    return (c.upper(), 1.0)


def _get_usd_per_major(major_curr: str) -> float:
    mc = (major_curr or "USD").upper().strip()
    if mc == "USD":
        return 1.0
    if mc == "RMB":
        mc = "CNY"

    with _FX_CACHE_LOCK:
        cached = _FX_CACHE.get(mc)
        if cached and (time.time() - cached["ts"]) < _FX_CACHE_TTL:
            return cached["rate"]

    rate = None
    if mc == "GEL":
        try:
            nbg_map = _fetch_nbg_date_map(None)
            usd_entry = nbg_map.get("USD")
            if usd_entry and usd_entry.get("rate", 0) > 0:
                qty = max(1, int(usd_entry.get("quantity") or 1))
                rate = qty / float(usd_entry["rate"])
        except Exception:
            rate = None

    if rate is None:
        try:
            pair = f"{mc}USD=X"
            q = get_single_quote(pair)
            if q and q.get("price") and float(q["price"]) > 0:
                rate = float(q["price"])
            else:
                inv_q = get_single_quote(f"USD{mc}=X")
                if inv_q and inv_q.get("price") and float(inv_q["price"]) > 0:
                    rate = 1.0 / float(inv_q["price"])
        except Exception:
            rate = None

    if rate is None or rate <= 0:
        rate = _STATIC_USD_RATES.get(mc, 1.0)

    with _FX_CACHE_LOCK:
        if len(_FX_CACHE) > 256:
            for k in list(_FX_CACHE.keys())[:64]:
                _FX_CACHE.pop(k, None)
        _FX_CACHE[mc] = {"ts": time.time(), "rate": float(rate)}
    return float(rate)


def _get_fx_conversion_rate(from_curr: str, to_curr: str) -> float:
    """Return multiplier converting 1 unit of `from_curr` into `to_curr` (supports GBp <-> GEL/USD)."""
    if not from_curr or not to_curr or from_curr == to_curr:
        return 1.0
    from_major, from_unit = _currency_to_major_and_unit(from_curr)
    to_major, to_unit = _currency_to_major_and_unit(to_curr)
    if from_major == to_major:
        return to_unit / from_unit
    # Try direct NBG cross when converting between GEL and another currency
    if from_major == "GEL" or to_major == "GEL":
        try:
            nbg_map = _fetch_nbg_date_map(None)
            other = to_major if from_major == "GEL" else from_major
            entry = nbg_map.get(other)
            if entry and entry.get("rate", 0) > 0:
                qty = max(1, int(entry.get("quantity") or 1))
                gel_per_other = float(entry["rate"]) / qty
                if from_major == "GEL":
                    return (1.0 / gel_per_other) * (to_unit / from_unit)
                return gel_per_other * (to_unit / from_unit)
        except Exception:
            pass
    usd_from = _get_usd_per_major(from_major)
    usd_to = _get_usd_per_major(to_major)
    if usd_to <= 0:
        return 1.0
    return (usd_from / usd_to) * (to_unit / from_unit)


def _get_yahoo_crumb_opener(force_refresh: bool = False):
    with _CRUMB_LOCK:
        if (
            not force_refresh
            and _CRUMB_STATE["opener"] is not None
            and _CRUMB_STATE["crumb"]
            and (time.time() - _CRUMB_STATE["ts"]) < _CRUMB_TTL
        ):
            return _CRUMB_STATE["opener"], _CRUMB_STATE["crumb"]

    cj = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(
        urllib.request.HTTPCookieProcessor(cj),
        urllib.request.HTTPSHandler(context=_get_ssl_context()),
    )
    opener.addheaders = [
        ("User-Agent", HEADERS["User-Agent"]),
        ("Accept", "application/json,text/plain,*/*"),
    ]
    try:
        resp_fc = opener.open("https://fc.yahoo.com", timeout=4.0)
        resp_fc.close()
    except urllib.error.HTTPError as e:
        e.close()
    except Exception:
        pass
    with opener.open("https://query1.finance.yahoo.com/v1/test/getcrumb", timeout=5.0) as crumb_resp:
        crumb = crumb_resp.read().decode("utf-8").strip()
    if not crumb or "<html" in crumb.lower():
        raise ValueError("Failed to obtain Yahoo Finance crumb")

    with _CRUMB_LOCK:
        _CRUMB_STATE["opener"] = opener
        _CRUMB_STATE["crumb"] = crumb
        _CRUMB_STATE["ts"] = time.time()
    return opener, crumb


def _fetch_yahoo_quote_summary(symbol: str) -> dict:
    sym = symbol.upper().strip()
    encoded_sym = urllib.parse.quote(sym, safe="")
    modules = "price,summaryDetail,defaultKeyStatistics,financialData,summaryProfile"
    for attempt in range(2):
        opener, crumb = _get_yahoo_crumb_opener(force_refresh=(attempt > 0))
        url = f"https://query1.finance.yahoo.com/v10/finance/quoteSummary/{encoded_sym}?modules={modules}&crumb={urllib.parse.quote(crumb, safe='')}"
        try:
            with opener.open(url, timeout=6.0) as resp:
                raw = resp.read().decode("utf-8")
            data = json.loads(raw)
            res = (data.get("quoteSummary") or {}).get("result") or []
            if res:
                return res[0]
            return {}
        except urllib.error.HTTPError as e:
            e.close()
            if attempt == 1:
                return {}
        except Exception:
            if attempt == 1:
                return {}
    return {}


def _fetch_yahoo_timeseries(symbol: str, types: list, years_back: int = 8) -> dict:
    sym = symbol.upper().strip()
    encoded_sym = urllib.parse.quote(sym, safe="")
    p2 = int(time.time()) + 86400
    p1 = max(1262304000, p2 - years_back * 365 * 86400)
    t_str = ",".join(types)
    url = (
        f"https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/{encoded_sym}"
        f"?type={urllib.parse.quote(t_str, safe=',')}&period1={p1}&period2={p2}"
    )
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=8.0, context=_get_ssl_context()) as resp:
        payload = json.loads(resp.read().decode("utf-8"))
    out = {}
    for item in ((payload.get("timeseries") or {}).get("result") or []):
        t_list = (item.get("meta") or {}).get("type") or []
        if not t_list:
            continue
        t_name = t_list[0]
        rows = item.get(t_name)
        if isinstance(rows, list) and rows:
            out[t_name] = rows
    return out


def _ts_row_val(row):
    if not isinstance(row, dict):
        return None
    rv = row.get("reportedValue")
    if isinstance(rv, dict):
        v = rv.get("raw")
    else:
        v = rv
    if v is None:
        return None
    try:
        f = float(v)
        return f if math.isfinite(f) else None
    except (TypeError, ValueError):
        return None


def _qs_raw(section: dict, key: str):
    if not isinstance(section, dict):
        return None
    val = section.get(key)
    if isinstance(val, dict):
        val = val.get("raw")
    if val is None:
        return None
    try:
        f = float(val)
        return f if math.isfinite(f) else None
    except (TypeError, ValueError):
        return None


def _date_to_ts(date_str: str) -> int:
    try:
        dt = datetime.strptime(str(date_str)[:10], "%Y-%m-%d").replace(tzinfo=timezone.utc)
        return int(dt.timestamp())
    except Exception:
        return 0


def compute_fundamental_scores(
    roe_pct=None,
    roa_pct=None,
    op_margin_pct=None,
    debt_to_equity=None,
    current_ratio=None,
    eps_ttm=None,
    fcf_per_share_ttm=None,
    eps_growth_pct=None,
    rev_growth_pct=None,
    peg_ratio=None,
    prev_roa_pct=None,
    prev_debt_to_equity=None,
    prev_current_ratio=None,
    prev_shares=None,
    cur_shares=None,
    prev_op_margin_pct=None,
):
    """Compute Piotroski F-Score (0-9) and Buffett Moat Score (0-100)."""
    # --- 1. Piotroski F-Score (0..9) ---
    f_score = 0
    if (eps_ttm is not None and eps_ttm > 0) or (roa_pct is not None and roa_pct > 0):
        f_score += 1  # F1: Positive Net Income / ROA
    if fcf_per_share_ttm is not None:
        if fcf_per_share_ttm > 0:
            f_score += 1  # F2: Positive Operating / Free Cash Flow
    elif eps_ttm is not None and eps_ttm > 0:
        f_score += 1  # Banks/Financials omit FCF; credit positive Net Income
    if roa_pct is not None and prev_roa_pct is not None:
        if roa_pct > prev_roa_pct:
            f_score += 1  # F3: Improving ROA
    elif eps_growth_pct is not None and eps_growth_pct > 0:
        f_score += 1
    if fcf_per_share_ttm is not None and eps_ttm is not None:
        if fcf_per_share_ttm >= eps_ttm * 0.85 and fcf_per_share_ttm > 0:
            f_score += 1  # F4: Accruals quality (Cash flow >= Earnings)
    elif eps_ttm is not None and eps_ttm > 0 and roe_pct is not None and roe_pct >= 12.0:
        f_score += 1
    if debt_to_equity is not None:
        if prev_debt_to_equity is not None:
            if debt_to_equity <= prev_debt_to_equity + 0.02:
                f_score += 1  # F5: Decreasing / stable leverage
        elif debt_to_equity < 1.0:
            f_score += 1
    if current_ratio is not None:
        if prev_current_ratio is not None:
            if current_ratio >= prev_current_ratio - 0.02:
                f_score += 1  # F6: Improving / stable liquidity
        elif current_ratio >= 1.1:
            f_score += 1
    elif roe_pct is not None and roe_pct >= 15.0:
        f_score += 1  # Financial institutions omit currentRatio; credit high ROE stability
    if cur_shares is not None and prev_shares is not None and prev_shares > 0:
        if cur_shares <= prev_shares * 1.015:
            f_score += 1  # F7: No significant share dilution
    if op_margin_pct is not None:
        if prev_op_margin_pct is not None:
            if op_margin_pct >= prev_op_margin_pct - 0.2:
                f_score += 1  # F8: Improving / stable margin
        elif op_margin_pct >= 12.0:
            f_score += 1
    if rev_growth_pct is not None and rev_growth_pct > 0:
        f_score += 1  # F9: Positive asset/revenue turnover expansion
    elif roe_pct is not None and roe_pct >= 15.0:
        f_score += 1

    # --- 2. Buffett Moat & Quality Score (0..100) ---
    # Pillar A: Profitability & Moat (40 pts)
    moat_pts = 0.0
    if roe_pct is not None:
        if roe_pct >= 25.0:
            moat_pts += 16.0
        elif roe_pct >= 15.0:
            moat_pts += 12.0
        elif roe_pct >= 10.0:
            moat_pts += 7.0
        elif roe_pct > 0:
            moat_pts += 3.0
    if op_margin_pct is not None:
        if op_margin_pct >= 25.0:
            moat_pts += 14.0
        elif op_margin_pct >= 15.0:
            moat_pts += 10.0
        elif op_margin_pct >= 8.0:
            moat_pts += 6.0
        elif op_margin_pct > 0:
            moat_pts += 2.0
    if fcf_per_share_ttm is not None and fcf_per_share_ttm > 0:
        moat_pts += 10.0 if (eps_ttm is None or fcf_per_share_ttm >= eps_ttm * 0.75) else 6.0
    elif eps_ttm is not None and eps_ttm > 0:
        moat_pts += 7.0 if fcf_per_share_ttm is None else 4.0

    # Pillar B: Balance Sheet Fortress (30 pts)
    fortress_pts = 0.0
    if debt_to_equity is not None:
        if debt_to_equity <= 0.35:
            fortress_pts += 18.0
        elif debt_to_equity <= 0.80:
            fortress_pts += 14.0
        elif debt_to_equity <= 1.50:
            fortress_pts += 8.0
        elif debt_to_equity <= 2.50:
            fortress_pts += 4.0
    else:
        fortress_pts += 10.0  # Neutral when bank/financial omits D/E
    if current_ratio is not None:
        if current_ratio >= 1.5:
            fortress_pts += 12.0
        elif current_ratio >= 1.0:
            fortress_pts += 8.0
        elif current_ratio >= 0.7:
            fortress_pts += 4.0
    else:
        fortress_pts += 6.0

    # Pillar C: Growth & GARP Discipline (30 pts)
    garp_pts = 0.0
    if eps_growth_pct is not None:
        if eps_growth_pct >= 15.0:
            garp_pts += 12.0
        elif eps_growth_pct >= 5.0:
            garp_pts += 8.0
        elif eps_growth_pct > 0:
            garp_pts += 4.0
    if rev_growth_pct is not None:
        if rev_growth_pct >= 10.0:
            garp_pts += 9.0
        elif rev_growth_pct > 0:
            garp_pts += 5.0
    if peg_ratio is not None and peg_ratio > 0:
        if peg_ratio <= 1.0:
            garp_pts += 9.0
        elif peg_ratio <= 1.6:
            garp_pts += 6.0
        elif peg_ratio <= 2.5:
            garp_pts += 3.0
    elif f_score >= 6:
        garp_pts += 6.0

    moat_score = max(0, min(100, int(round(moat_pts + fortress_pts + garp_pts))))
    return f_score, moat_score


def _is_likely_non_equity_symbol(sym: str) -> bool:
    s = (sym or "").upper().strip()
    if not s:
        return True
    if ":" in s or s.endswith("=X") or s.endswith("=F") or s.startswith("^"):
        return True
    if any(s.endswith(suf) for suf in ("USDT", "USDC", "BUSD", "FDUSD")):
        return True
    if _parse_gel_symbol(s) is not None:
        return True
    return False


_SNAPSHOT_LOCK = threading.Lock()
_SNAPSHOT_CACHE = None


def _load_fundamentals_snapshot():
    global _SNAPSHOT_CACHE
    with _SNAPSHOT_LOCK:
        if _SNAPSHOT_CACHE is not None:
            return _SNAPSHOT_CACHE
    snap_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "web", "data", "stock_fundamentals_snapshot.json")
    if not os.path.exists(snap_path):
        return {}
    try:
        with open(snap_path, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        if isinstance(data, dict):
            with _SNAPSHOT_LOCK:
                _SNAPSHOT_CACHE = data
            return data
        return {}
    except Exception:
        return {}


def get_stock_fundamentals_data(symbol: str, force_refresh: bool = False, allow_snapshot: bool = True) -> dict:
    sym = (symbol or "").upper().strip()
    now_ts = int(time.time())
    if not sym or ".." in sym or len(sym) > 80:
        raise ValueError("Invalid symbol format")

    if _is_likely_non_equity_symbol(sym):
        return {
            "ok": True,
            "symbol": sym,
            "isEquity": False,
            "source": "NON_EQUITY",
            "stale": False,
            "updatedAt": now_ts,
            "currency": "USD",
            "financialCurrency": "USD",
            "fxRateApplied": 1.0,
            "meta": {"shortName": sym, "quoteType": "CRYPTO_OR_FX"},
            "current": None,
            "points": [],
            "trailingMultiples": [],
        }

    if not _is_valid_symbol(sym):
        raise ValueError("Invalid symbol format")

    with _FUND_CACHE_LOCK:
        cached = _FUND_CACHE.get(sym)
        if not force_refresh and cached and (time.time() - cached["ts"]) < _FUND_CACHE_TTL:
            return cached["data"]

    try:
        ts_types = [
            "quarterlyDilutedEPS", "quarterlyBasicEPS", "quarterlyNetIncome",
            "quarterlyTotalRevenue", "quarterlyOperatingIncome",
            "quarterlyFreeCashFlow", "quarterlyOperatingCashFlow",
            "quarterlyStockholdersEquity",
            "quarterlyOrdinarySharesNumber", "quarterlyTotalDebt",
            "quarterlyCashAndCashEquivalents", "quarterlyCurrentAssets",
            "quarterlyCurrentLiabilities", "quarterlyTotalAssets",
            "annualDilutedEPS", "annualNetIncome", "annualTotalRevenue",
            "annualOperatingIncome", "annualFreeCashFlow", "annualStockholdersEquity",
            "annualOrdinarySharesNumber", "annualTotalDebt", "annualTotalAssets",
            "trailingPeRatio", "trailingPbRatio", "trailingPsRatio", "trailingEvToEbitda",
        ]

        with ThreadPoolExecutor(max_workers=2) as pool:
            fut_qs = pool.submit(_fetch_yahoo_quote_summary, sym)
            fut_ts = pool.submit(_fetch_yahoo_timeseries, sym, ts_types, 8)
            qs_data = fut_qs.result()
            ts_data = fut_ts.result()

        price_sec = qs_data.get("price") or {}
        summary_sec = qs_data.get("summaryDetail") or {}
        stats_sec = qs_data.get("defaultKeyStatistics") or {}
        fin_sec = qs_data.get("financialData") or {}
        prof_sec = qs_data.get("summaryProfile") or {}

        quote_type = str(price_sec.get("quoteType") or "").upper()
        if quote_type in ("CRYPTOCURRENCY", "CURRENCY", "FUTURE", "INDEX", "ETF", "MUTUALFUND"):
            etf_pe = _qs_raw(summary_sec, "trailingPE")
            etf_div_trail = _qs_raw(summary_sec, "trailingAnnualDividendYield")
            etf_div = etf_div_trail if etf_div_trail is not None else _qs_raw(summary_sec, "dividendYield")
            if etf_div_trail is not None:
                etf_div_pct = round(etf_div_trail * 100.0, 2)
            elif etf_div is not None:
                etf_div_pct = round(etf_div * 100.0, 2) if etf_div < 0.25 else round(etf_div, 2)
            else:
                etf_div_pct = None
            return {
                "ok": True,
                "symbol": sym,
                "isEquity": False,
                "source": "NON_EQUITY" if quote_type != "ETF" else "ETF_NO_BALANCE_SHEET",
                "stale": False,
                "updatedAt": now_ts,
                "currency": price_sec.get("currency") or "USD",
                "financialCurrency": "USD",
                "fxRateApplied": 1.0,
                "meta": {
                    "shortName": price_sec.get("shortName") or sym,
                    "quoteType": quote_type,
                    "pe": round(etf_pe, 2) if etf_pe is not None else None,
                    "dividendYieldPct": etf_div_pct,
                },
                "current": None,
                "points": [],
                "trailingMultiples": [],
            }

        chart_currency = price_sec.get("currency") or summary_sec.get("currency") or "USD"
        fin_currency = fin_sec.get("financialCurrency") or chart_currency
        _, chart_unit = _currency_to_major_and_unit(chart_currency)

        cur_price = _qs_raw(price_sec, "regularMarketPrice") or _qs_raw(fin_sec, "currentPrice")
        if cur_price is None:
            q_fallback = get_single_quote(sym)
            cur_price = q_fallback.get("price")

        shares_out = _qs_raw(stats_sec, "sharesOutstanding")
        mcap_major = _qs_raw(price_sec, "marketCap") or _qs_raw(summary_sec, "marketCap")
        implied_chart_shares = None
        if mcap_major and cur_price and cur_price > 0:
            # marketCap is always in major currency (GBP for .L), while cur_price is in chart_currency (GBp)
            implied_chart_shares = (mcap_major * chart_unit) / cur_price
            if not shares_out or abs(implied_chart_shares - shares_out) / max(1.0, implied_chart_shares) > 0.20:
                shares_out = implied_chart_shares

        # Detect statement currency from timeseries rows if present
        stmt_currency = fin_currency
        for key_cand in ("quarterlyStockholdersEquity", "quarterlyNetIncome", "annualNetIncome"):
            rows = ts_data.get(key_cand) or []
            if rows and rows[-1].get("currencyCode"):
                stmt_currency = rows[-1]["currencyCode"]
                break

        stmt_to_chart_fx = _get_fx_conversion_rate(stmt_currency, chart_currency)
        major_to_chart_fx = chart_unit  # e.g. 100.0 for GBp, 1.0 for USD

        # Parse annual and quarterly timeseries into date-keyed maps
        def _extract_map(series_key: str) -> dict:
            m = {}
            for row in (ts_data.get(series_key) or []):
                d = row.get("asOfDate")
                v = _ts_row_val(row)
                if d and v is not None:
                    m[str(d)[:10]] = v
            return m

        q_ni = _extract_map("quarterlyNetIncome")
        q_rev = _extract_map("quarterlyTotalRevenue")
        q_op = _extract_map("quarterlyOperatingIncome")
        q_fcf = _extract_map("quarterlyFreeCashFlow")
        q_ocf = _extract_map("quarterlyOperatingCashFlow")
        q_eq = _extract_map("quarterlyStockholdersEquity")
        q_debt = _extract_map("quarterlyTotalDebt")
        q_cash = _extract_map("quarterlyCashAndCashEquivalents")
        q_ca = _extract_map("quarterlyCurrentAssets")
        q_cl = _extract_map("quarterlyCurrentLiabilities")
        q_ta = _extract_map("quarterlyTotalAssets")
        q_shares = _extract_map("quarterlyOrdinarySharesNumber")
        q_eps_raw = _extract_map("quarterlyDilutedEPS") or _extract_map("quarterlyBasicEPS")

        a_ni = _extract_map("annualNetIncome")
        a_rev = _extract_map("annualTotalRevenue")
        a_op = _extract_map("annualOperatingIncome")
        a_fcf = _extract_map("annualFreeCashFlow")
        a_eq = _extract_map("annualStockholdersEquity")
        a_debt = _extract_map("annualTotalDebt")
        a_ta = _extract_map("annualTotalAssets")
        a_shares = _extract_map("annualOrdinarySharesNumber")
        a_eps_raw = _extract_map("annualDilutedEPS")

        # Determine effective share count scale (handles ADRs like BABA 8x AND dual-class like BRK-B 1/1500x)
        latest_q_shares = None
        if q_shares:
            latest_q_shares = q_shares[sorted(q_shares.keys())[-1]]
        elif a_shares:
            latest_q_shares = a_shares[sorted(a_shares.keys())[-1]]

        adr_ratio = 1.0
        ref_shares = implied_chart_shares or shares_out
        if ref_shares and latest_q_shares and ref_shares > 0 and latest_q_shares > 0:
            ratio_cand = latest_q_shares / ref_shares
            if ratio_cand > 1.35:
                adr_ratio = float(round(ratio_cand)) if abs(ratio_cand - round(ratio_cand)) <= 0.25 else ratio_cand
            elif ratio_cand < 0.74:
                inv_cand = ref_shares / latest_q_shares
                if abs(inv_cand - round(inv_cand)) <= max(0.25, inv_cand * 0.05):
                    adr_ratio = 1.0 / float(round(inv_cand))
                else:
                    adr_ratio = ratio_cand

        def _eff_shares(raw_shares):
            if raw_shares and raw_shares > 0:
                return raw_shares / adr_ratio
            return ref_shares

        # Build chronological quarterly points with rolling TTM sums
        q_dates = sorted(set(q_ni.keys()) | set(q_eq.keys()) | set(q_rev.keys()) | set(q_eps_raw.keys()))
        a_dates = sorted(set(a_ni.keys()) | set(a_eq.keys()) | set(a_rev.keys()))

        earliest_q = q_dates[0] if q_dates else "9999-99-99"
        points = []

        # 1) Historical Annual Anchor Points strictly prior to quarterly series
        for d in a_dates:
            if d >= earliest_q and q_dates:
                continue
            sh = _eff_shares(a_shares.get(d))
            if not sh or sh <= 0:
                continue
            ni = a_ni.get(d)
            rev = a_rev.get(d)
            op = a_op.get(d)
            fcf = a_fcf.get(d)
            eq = a_eq.get(d)
            debt = a_debt.get(d)
            ta = a_ta.get(d)

            eps_ttm = (ni * stmt_to_chart_fx / sh) if ni is not None else (
                a_eps_raw[d] * stmt_to_chart_fx if d in a_eps_raw else None
            )
            bvps = (eq * stmt_to_chart_fx / sh) if eq is not None else None
            fcf_ps = (fcf * stmt_to_chart_fx / sh) if fcf is not None else None
            rev_ps = (rev * stmt_to_chart_fx / sh) if rev is not None else None

            roe_pct = (ni / eq * 100.0) if (ni is not None and eq and eq > 0) else None
            roa_pct = (ni / ta * 100.0) if (ni is not None and ta and ta > 0) else None
            op_margin = (op / rev * 100.0) if (op is not None and rev and rev > 0) else None
            de_ratio = (debt / eq) if (debt is not None and eq and eq > 0) else None

            prev_pt = points[-1] if points else None
            eps_growth = None
            rev_growth = None
            if prev_pt and prev_pt.get("epsTtm") and prev_pt["epsTtm"] > 0 and eps_ttm is not None:
                eps_growth = ((eps_ttm - prev_pt["epsTtm"]) / abs(prev_pt["epsTtm"])) * 100.0
            if prev_pt and prev_pt.get("revPerShareTtm") and prev_pt["revPerShareTtm"] > 0 and rev_ps is not None:
                rev_growth = ((rev_ps - prev_pt["revPerShareTtm"]) / prev_pt["revPerShareTtm"]) * 100.0

            f_sc, moat_sc = compute_fundamental_scores(
                roe_pct=roe_pct, roa_pct=roa_pct, op_margin_pct=op_margin,
                debt_to_equity=de_ratio, eps_ttm=eps_ttm, fcf_per_share_ttm=fcf_ps,
                eps_growth_pct=eps_growth, rev_growth_pct=rev_growth,
                prev_roa_pct=prev_pt.get("roaPct") if prev_pt else None,
                prev_debt_to_equity=prev_pt.get("debtToEquity") if prev_pt else None,
                prev_op_margin_pct=prev_pt.get("operatingMarginPct") if prev_pt else None,
                prev_shares=prev_pt.get("_shares") if prev_pt else None,
                cur_shares=sh,
            )

            points.append({
                "time": _date_to_ts(d),
                "date": d,
                "epsTtm": round(eps_ttm, 4) if eps_ttm is not None else None,
                "bvps": round(bvps, 4) if bvps is not None else None,
                "fcfPerShareTtm": round(fcf_ps, 4) if fcf_ps is not None else None,
                "revPerShareTtm": round(rev_ps, 4) if rev_ps is not None else None,
                "roePct": round(roe_pct, 2) if roe_pct is not None else None,
                "roaPct": round(roa_pct, 2) if roa_pct is not None else None,
                "operatingMarginPct": round(op_margin, 2) if op_margin is not None else None,
                "debtToEquity": round(de_ratio, 3) if de_ratio is not None else None,
                "currentRatio": None,
                "epsGrowthPct": round(eps_growth, 2) if eps_growth is not None else None,
                "revGrowthPct": round(rev_growth, 2) if rev_growth is not None else None,
                "piotroskiFScore": f_sc,
                "moatScore": moat_sc,
                "_shares": sh,
            })

        # 2) Rolling Quarterly TTM Points
        def _rolling_ttm(val_map: dict, idx_pos: int, fallback_annual_map: dict = None):
            window = [val_map.get(q_dates[k]) for k in range(max(0, idx_pos - 3), idx_pos + 1)]
            valid = [x for x in window if x is not None]
            if not valid:
                return None
            if len(valid) == 4:
                return sum(valid)
            # Scale partial quarterly window if fewer than 4 quarters available, or blend with latest annual
            if fallback_annual_map:
                d_cur = q_dates[idx_pos]
                prior_annuals = [ad for ad in a_dates if ad <= d_cur and ad in fallback_annual_map]
                if prior_annuals:
                    return fallback_annual_map[prior_annuals[-1]]
            return sum(valid) * (4.0 / len(valid))

        q_points = []
        last_known_eq = None
        eq_gap_count = 0
        for i, d in enumerate(q_dates):
            sh = _eff_shares(q_shares.get(d))
            if not sh or sh <= 0:
                continue
            ni_ttm = _rolling_ttm(q_ni, i, a_ni)
            rev_ttm = _rolling_ttm(q_rev, i, a_rev)
            op_ttm = _rolling_ttm(q_op, i, a_op)
            fcf_ttm = _rolling_ttm(q_fcf, i, a_fcf)
            if fcf_ttm is None:
                fcf_ttm = _rolling_ttm(q_ocf, i)

            eq = q_eq.get(d)
            if eq is not None:
                last_known_eq = eq
                eq_gap_count = 0
            elif last_known_eq is not None and eq_gap_count < 2:
                eq = last_known_eq
                eq_gap_count += 1
            debt = q_debt.get(d)
            cash = q_cash.get(d)
            ca = q_ca.get(d)
            cl = q_cl.get(d)
            ta = q_ta.get(d)

            eps_ttm = (ni_ttm * stmt_to_chart_fx / sh) if ni_ttm is not None else None
            if eps_ttm is None and d in q_eps_raw:
                eps_w = [q_eps_raw.get(q_dates[k]) for k in range(max(0, i - 3), i + 1) if q_eps_raw.get(q_dates[k]) is not None]
                if eps_w:
                    eps_ttm = sum(eps_w) * (4.0 / len(eps_w)) * stmt_to_chart_fx

            bvps = (eq * stmt_to_chart_fx / sh) if eq is not None else None
            fcf_ps = (fcf_ttm * stmt_to_chart_fx / sh) if fcf_ttm is not None else None
            rev_ps = (rev_ttm * stmt_to_chart_fx / sh) if rev_ttm is not None else None
            net_cash_ps = ((cash - (debt or 0.0)) * stmt_to_chart_fx / sh) if cash is not None else None

            roe_pct = (ni_ttm / eq * 100.0) if (ni_ttm is not None and eq and eq > 0) else None
            roa_pct = (ni_ttm / ta * 100.0) if (ni_ttm is not None and ta and ta > 0) else None
            op_margin = (op_ttm / rev_ttm * 100.0) if (op_ttm is not None and rev_ttm and rev_ttm > 0) else None
            de_ratio = (debt / eq) if (debt is not None and eq and eq > 0) else None
            cur_ratio = (ca / cl) if (ca is not None and cl and cl > 0) else None

            # Compare YoY (4 quarters prior in the quarterly series) if available, else previous point
            yoy_ref = q_points[-4] if len(q_points) >= 4 else (points[-1] if points else None)
            eps_growth = None
            rev_growth = None
            if yoy_ref and yoy_ref.get("epsTtm") and yoy_ref["epsTtm"] > 0 and eps_ttm is not None:
                raw_eg = ((eps_ttm - yoy_ref["epsTtm"]) / abs(yoy_ref["epsTtm"])) * 100.0
                eps_growth = max(-95.0, min(500.0, raw_eg))
            if yoy_ref and yoy_ref.get("revPerShareTtm") and yoy_ref["revPerShareTtm"] > 0 and rev_ps is not None:
                raw_rg = ((rev_ps - yoy_ref["revPerShareTtm"]) / yoy_ref["revPerShareTtm"]) * 100.0
                rev_growth = max(-95.0, min(500.0, raw_rg))

            f_sc, moat_sc = compute_fundamental_scores(
                roe_pct=roe_pct, roa_pct=roa_pct, op_margin_pct=op_margin,
                debt_to_equity=de_ratio, current_ratio=cur_ratio,
                eps_ttm=eps_ttm, fcf_per_share_ttm=fcf_ps,
                eps_growth_pct=eps_growth, rev_growth_pct=rev_growth,
                prev_roa_pct=yoy_ref.get("roaPct") if yoy_ref else None,
                prev_debt_to_equity=yoy_ref.get("debtToEquity") if yoy_ref else None,
                prev_current_ratio=yoy_ref.get("currentRatio") if yoy_ref else None,
                prev_op_margin_pct=yoy_ref.get("operatingMarginPct") if yoy_ref else None,
                prev_shares=yoy_ref.get("_shares") if yoy_ref else None,
                cur_shares=sh,
            )

            q_pt = {
                "time": _date_to_ts(d),
                "date": d,
                "epsTtm": round(eps_ttm, 4) if eps_ttm is not None else None,
                "bvps": round(bvps, 4) if bvps is not None else None,
                "fcfPerShareTtm": round(fcf_ps, 4) if fcf_ps is not None else None,
                "revPerShareTtm": round(rev_ps, 4) if rev_ps is not None else None,
                "netCashPerShare": round(net_cash_ps, 4) if net_cash_ps is not None else None,
                "roePct": round(roe_pct, 2) if roe_pct is not None else None,
                "roaPct": round(roa_pct, 2) if roa_pct is not None else None,
                "operatingMarginPct": round(op_margin, 2) if op_margin is not None else None,
                "debtToEquity": round(de_ratio, 3) if de_ratio is not None else None,
                "currentRatio": round(cur_ratio, 2) if cur_ratio is not None else None,
                "epsGrowthPct": round(eps_growth, 2) if eps_growth is not None else None,
                "revGrowthPct": round(rev_growth, 2) if rev_growth is not None else None,
                "piotroskiFScore": f_sc,
                "moatScore": moat_sc,
                "_shares": sh,
            }
            points.append(q_pt)
            q_points.append(q_pt)

        yoy_ref_cur = q_points[-5] if len(q_points) >= 5 else (points[-2] if len(points) >= 2 else None)
        cur_shares_val = q_points[-1].get("_shares") if q_points else (points[-1].get("_shares") if points else shares_out)
        prev_shares_val = yoy_ref_cur.get("_shares") if yoy_ref_cur else None

        for pt in points:
            pt.pop("_shares", None)
        points.sort(key=lambda x: x["time"])

        # Parse trailing multiples snapshots (PE, PB, PS, EV/EBITDA)
        pe_map = _extract_map("trailingPeRatio")
        pb_map = _extract_map("trailingPbRatio")
        ps_map = _extract_map("trailingPsRatio")
        ev_map = _extract_map("trailingEvToEbitda")
        m_dates = sorted(set(pe_map.keys()) | set(pb_map.keys()) | set(ps_map.keys()) | set(ev_map.keys()))
        trailing_multiples = [
            {
                "time": _date_to_ts(d),
                "date": d,
                "pe": round(pe_map[d], 3) if d in pe_map else None,
                "pb": round(pb_map[d], 3) if d in pb_map else None,
                "ps": round(ps_map[d], 3) if d in ps_map else None,
                "evToEbitda": round(ev_map[d], 3) if d in ev_map else None,
            }
            for d in m_dates
        ]

        # Build authoritative `current` summary combining quoteSummary + normalized timeseries
        last_pt = points[-1] if points else {}
        last_tm = trailing_multiples[-1] if trailing_multiples else {}

        qs_pe = _qs_raw(summary_sec, "trailingPE") or last_tm.get("pe")
        qs_fwd_pe = _qs_raw(summary_sec, "forwardPE") or _qs_raw(stats_sec, "forwardPE")
        qs_eps = _qs_raw(stats_sec, "trailingEps")
        # Yahoo quoteSummary trailingEps is in major currency (e.g. GBP for .L, USD for US)
        eps_ttm_cur = None
        if qs_eps is not None:
            eps_ttm_cur = qs_eps * major_to_chart_fx
        elif cur_price and qs_pe and qs_pe > 0:
            eps_ttm_cur = cur_price / qs_pe
        elif last_pt.get("epsTtm") is not None:
            eps_ttm_cur = last_pt["epsTtm"]

        qs_fwd_eps = _qs_raw(stats_sec, "forwardEps")
        fwd_eps_cur = None
        if qs_fwd_eps is not None:
            cand_major = qs_fwd_eps * major_to_chart_fx
            chart_major_curr, _ = _currency_to_major_and_unit(chart_currency)
            if stmt_currency != chart_major_curr and eps_ttm_cur and eps_ttm_cur > 0:
                cand_stmt = qs_fwd_eps * stmt_to_chart_fx
                if cand_major > eps_ttm_cur * 2.0 and (0.35 * eps_ttm_cur <= cand_stmt <= 2.2 * eps_ttm_cur):
                    fwd_eps_cur = cand_stmt
                    if cur_price and fwd_eps_cur > 0:
                        qs_fwd_pe = cur_price / fwd_eps_cur
                else:
                    fwd_eps_cur = cand_major
            else:
                fwd_eps_cur = cand_major

        # BVPS: prefer normalized timeseries equity/shares (or quoteSummary bookValue converted from fin_currency -> chart_currency)
        bvps_cur = last_pt.get("bvps")
        qs_bv = _qs_raw(stats_sec, "bookValue")
        if bvps_cur is None and qs_bv is not None:
            bvps_cur = qs_bv * _get_fx_conversion_rate(fin_currency, chart_currency)

        fcf_ps_cur = last_pt.get("fcfPerShareTtm")
        qs_fcf = _qs_raw(fin_sec, "freeCashflow")
        if fcf_ps_cur is None and qs_fcf is not None and shares_out and shares_out > 0:
            fcf_ps_cur = (qs_fcf * _get_fx_conversion_rate(fin_currency, chart_currency)) / shares_out

        pe_cur = (cur_price / eps_ttm_cur) if (cur_price and eps_ttm_cur and eps_ttm_cur > 0) else qs_pe
        pb_cur = (cur_price / bvps_cur) if (cur_price and bvps_cur and bvps_cur > 0) else last_tm.get("pb")
        pfcf_cur = (cur_price / fcf_ps_cur) if (cur_price and fcf_ps_cur and fcf_ps_cur > 0) else None
        ps_cur = _qs_raw(summary_sec, "priceToSalesTrailing12Months") or last_tm.get("ps")
        ev_ebitda_cur = _qs_raw(stats_sec, "enterpriseToEbitda") or last_tm.get("evToEbitda")

        roe_cur = (_qs_raw(fin_sec, "returnOnEquity") * 100.0) if _qs_raw(fin_sec, "returnOnEquity") is not None else last_pt.get("roePct")
        roa_cur = (_qs_raw(fin_sec, "returnOnAssets") * 100.0) if _qs_raw(fin_sec, "returnOnAssets") is not None else last_pt.get("roaPct")
        op_m_cur = (_qs_raw(fin_sec, "operatingMargins") * 100.0) if _qs_raw(fin_sec, "operatingMargins") is not None else last_pt.get("operatingMarginPct")
        de_raw = _qs_raw(fin_sec, "debtToEquity")
        de_cur = (de_raw / 100.0) if de_raw is not None else last_pt.get("debtToEquity")
        cur_ratio_raw = _qs_raw(fin_sec, "currentRatio")
        cur_ratio_cur = cur_ratio_raw if cur_ratio_raw is not None else last_pt.get("currentRatio")

        eps_g_raw = _qs_raw(fin_sec, "earningsGrowth")
        if eps_g_raw is None:
            eps_g_raw = _qs_raw(stats_sec, "earningsQuarterlyGrowth")
        eps_g_cur = (eps_g_raw * 100.0) if eps_g_raw is not None else last_pt.get("epsGrowthPct")
        rev_g_raw = _qs_raw(fin_sec, "revenueGrowth")
        rev_g_cur = (rev_g_raw * 100.0) if rev_g_raw is not None else last_pt.get("revGrowthPct")

        peg_cur = _qs_raw(stats_sec, "pegRatio")
        if peg_cur is None and pe_cur and pe_cur > 0 and eps_g_cur and eps_g_cur > 0:
            peg_cur = pe_cur / eps_g_cur

        div_y_trail = _qs_raw(summary_sec, "trailingAnnualDividendYield")
        if div_y_trail is not None:
            div_y_cur = div_y_trail * 100.0
        else:
            div_y_raw = _qs_raw(summary_sec, "dividendYield")
            div_y_cur = (div_y_raw * 100.0) if (div_y_raw is not None and div_y_raw < 0.25) else div_y_raw

        if (
            not points
            and not trailing_multiples
            and eps_ttm_cur is None
            and bvps_cur is None
            and fcf_ps_cur is None
            and roe_cur is None
            and pe_cur is None
            and pb_cur is None
            and ps_cur is None
        ):
            raise ValueError(f"No fundamental data available for {sym}")

        f_cur, moat_cur = compute_fundamental_scores(
            roe_pct=roe_cur, roa_pct=roa_cur, op_margin_pct=op_m_cur,
            debt_to_equity=de_cur, current_ratio=cur_ratio_cur,
            eps_ttm=eps_ttm_cur, fcf_per_share_ttm=fcf_ps_cur,
            eps_growth_pct=eps_g_cur, rev_growth_pct=rev_g_cur,
            peg_ratio=peg_cur,
            prev_roa_pct=yoy_ref_cur.get("roaPct") if yoy_ref_cur else None,
            prev_debt_to_equity=yoy_ref_cur.get("debtToEquity") if yoy_ref_cur else None,
            prev_current_ratio=yoy_ref_cur.get("currentRatio") if yoy_ref_cur else None,
            prev_op_margin_pct=yoy_ref_cur.get("operatingMarginPct") if yoy_ref_cur else None,
            prev_shares=prev_shares_val,
            cur_shares=cur_shares_val,
        )

        # Intrinsic Value benchmarks
        graham_num = math.sqrt(22.5 * eps_ttm_cur * bvps_cur) if (eps_ttm_cur and eps_ttm_cur > 0 and bvps_cur and bvps_cur > 0) else None
        g_clamped = max(0.0, min(18.0, float(7.0 if eps_g_cur is None else eps_g_cur)))
        base_cf = eps_ttm_cur
        if fcf_ps_cur is not None and fcf_ps_cur > 0 and eps_ttm_cur is not None and eps_ttm_cur > 0:
            base_cf = 0.6 * eps_ttm_cur + 0.4 * fcf_ps_cur
        elif fcf_ps_cur is not None and fcf_ps_cur > 0 and (eps_ttm_cur is None or eps_ttm_cur <= 0):
            base_cf = fcf_ps_cur
        dcf_fair = (base_cf * (8.5 + 2.0 * g_clamped) * (4.4 / 4.8)) if (base_cf and base_cf > 0) else None

        pe_hist_vals = [x["pe"] for x in trailing_multiples if x.get("pe") and 2.0 < x["pe"] < 120.0]
        hist_mean_pe = (sum(pe_hist_vals) / len(pe_hist_vals)) if pe_hist_vals else (min(28.0, max(12.0, pe_cur)) if (pe_cur and pe_cur > 0) else 18.0)
        hist_pe_fair = (eps_ttm_cur * hist_mean_pe) if (eps_ttm_cur and eps_ttm_cur > 0) else None

        # Adaptive composite fair value (higher Graham weight for banks/asset-heavy, higher DCF+HistPE for asset-light tech)
        sector = str(prof_sec.get("sector") or "")
        is_financial = "financial" in sector.lower() or "bank" in str(prof_sec.get("industry") or "").lower() or (pb_cur is not None and pb_cur < 3.5 and (fcf_ps_cur is None or fcf_ps_cur <= 0))
        comp_parts = []
        if graham_num is not None:
            comp_parts.append((graham_num, 0.55 if is_financial else 0.15))
        if dcf_fair is not None:
            comp_parts.append((dcf_fair, 0.20 if is_financial else 0.50))
        if hist_pe_fair is not None:
            comp_parts.append((hist_pe_fair, 0.25 if is_financial else 0.35))
        if comp_parts:
            w_sum = sum(w for _, w in comp_parts)
            comp_fair = sum(v * w for v, w in comp_parts) / w_sum
        else:
            comp_fair = None

        current_summary = {
            "price": round(cur_price, 4) if cur_price is not None else None,
            "epsTtm": round(eps_ttm_cur, 4) if eps_ttm_cur is not None else None,
            "forwardEps": round(fwd_eps_cur, 4) if fwd_eps_cur is not None else None,
            "bvps": round(bvps_cur, 4) if bvps_cur is not None else None,
            "fcfPerShareTtm": round(fcf_ps_cur, 4) if fcf_ps_cur is not None else None,
            "pe": round(pe_cur, 2) if pe_cur is not None else None,
            "forwardPe": round(qs_fwd_pe, 2) if qs_fwd_pe is not None else None,
            "pb": round(pb_cur, 2) if pb_cur is not None else None,
            "pfcf": round(pfcf_cur, 2) if pfcf_cur is not None else None,
            "ps": round(ps_cur, 2) if ps_cur is not None else None,
            "evToEbitda": round(ev_ebitda_cur, 2) if ev_ebitda_cur is not None else None,
            "pegRatio": round(peg_cur, 2) if peg_cur is not None else None,
            "roePct": round(roe_cur, 2) if roe_cur is not None else None,
            "roaPct": round(roa_cur, 2) if roa_cur is not None else None,
            "operatingMarginPct": round(op_m_cur, 2) if op_m_cur is not None else None,
            "debtToEquity": round(de_cur, 3) if de_cur is not None else None,
            "netCashPerShare": last_pt.get("netCashPerShare"),
            "currentRatio": round(cur_ratio_cur, 2) if cur_ratio_cur is not None else None,
            "dividendYieldPct": round(div_y_cur, 2) if div_y_cur is not None else None,
            "epsGrowthPct": round(eps_g_cur, 2) if eps_g_cur is not None else None,
            "revGrowthPct": round(rev_g_cur, 2) if rev_g_cur is not None else None,
            "piotroskiFScore": f_cur,
            "moatScore": moat_cur,
            "grahamNumber": round(graham_num, 2) if graham_num is not None else None,
            "dcfFairValue": round(dcf_fair, 2) if dcf_fair is not None else None,
            "histMeanPe": round(hist_mean_pe, 2) if hist_mean_pe is not None else None,
            "histMeanPeFairValue": round(hist_pe_fair, 2) if hist_pe_fair is not None else None,
            "compositeFairValue": round(comp_fair, 2) if comp_fair is not None else None,
        }

        payload = {
            "ok": True,
            "symbol": sym,
            "isEquity": True,
            "source": "YAHOO_FUNDAMENTALS",
            "stale": False,
            "updatedAt": now_ts,
            "currency": chart_currency,
            "financialCurrency": stmt_currency,
            "fxRateApplied": round(stmt_to_chart_fx, 6),
            "meta": {
                "shortName": price_sec.get("shortName") or price_sec.get("longName") or sym,
                "sector": sector,
                "industry": prof_sec.get("industry") or "",
                "quoteType": quote_type or "EQUITY",
                "price": cur_price,
                "marketCap": mcap_major,
                "sharesOutstanding": shares_out,
                "adrRatio": adr_ratio,
            },
            "current": current_summary,
            "points": points,
            "trailingMultiples": trailing_multiples,
        }

        with _FUND_CACHE_LOCK:
            if len(_FUND_CACHE) > 256:
                for k in list(_FUND_CACHE.keys())[:64]:
                    _FUND_CACHE.pop(k, None)
            _FUND_CACHE[sym] = {"ts": time.time(), "data": payload}
        return payload

    except Exception as exc:
        with _FUND_CACHE_LOCK:
            cached = _FUND_CACHE.get(sym)
            if cached:
                stale_copy = dict(cached["data"])
                stale_copy["stale"] = True
                stale_copy["source"] = "YAHOO_FUNDAMENTALS_STALE_CACHE"
                stale_copy["warning"] = str(exc)
                return stale_copy

        if allow_snapshot:
            snap = _load_fundamentals_snapshot()
            stocks_snap = snap.get("stocks") or {}
            if sym in stocks_snap:
                s_entry = dict(stocks_snap[sym])
                s_entry["ok"] = True
                s_entry["stale"] = True
                s_entry["source"] = "FUNDAMENTALS_SNAPSHOT"
                s_entry["warning"] = str(exc)
                return s_entry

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


_MACRO_BUFFETT_LOCK = threading.Lock()
_MACRO_BUFFETT_CACHE = {"data": None, "ts": 0.0}
_MACRO_BUFFETT_TTL = 12 * 3600.0

# Official BEA US Nominal GDP annual/quarterly anchors (in USD Trillions) for smooth interpolation
_US_GDP_ANCHORS = [
    ("2015-07-01", 18.295), ("2016-07-01", 18.805), ("2017-07-01", 19.612),
    ("2018-07-01", 20.657), ("2019-07-01", 21.540), ("2020-07-01", 21.354),
    ("2021-07-01", 23.726), ("2022-07-01", 26.055), ("2023-07-01", 27.812),
    ("2024-07-01", 29.298), ("2025-07-01", 30.770), ("2026-07-01", 32.150),
]


def _fetch_worldbank_us_gdp() -> list:
    anchors = {_date_to_ts(d): v * 1e12 for d, v in _US_GDP_ANCHORS}
    try:
        url = "https://api.worldbank.org/v2/country/USA/indicator/NY.GDP.MKTP.CD?format=json&per_page=20"
        req = urllib.request.Request(url, headers=HEADERS)
        with urllib.request.urlopen(req, timeout=5.0, context=_get_ssl_context()) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        if isinstance(payload, list) and len(payload) > 1 and isinstance(payload[1], list):
            for row in payload[1]:
                yr = row.get("date")
                val = row.get("value")
                if yr and val and float(val) > 0:
                    ts = _date_to_ts(f"{yr}-07-01")
                    if ts > 0:
                        anchors[ts] = float(val)
    except Exception:
        pass
    return sorted(anchors.items(), key=lambda x: x[0])


def _interpolate_gdp_at(ts: int, gdp_anchors: list) -> float:
    if not gdp_anchors:
        return 30.77e12
    if ts <= gdp_anchors[0][0]:
        return gdp_anchors[0][1]
    if ts >= gdp_anchors[-1][0]:
        # Extrapolate modestly at ~4.5% nominal annual GDP growth beyond latest anchor
        dt_years = (ts - gdp_anchors[-1][0]) / (365.25 * 86400.0)
        return gdp_anchors[-1][1] * ((1.045) ** min(2.0, dt_years))
    for i in range(1, len(gdp_anchors)):
        t0, v0 = gdp_anchors[i - 1]
        t1, v1 = gdp_anchors[i]
        if t0 <= ts <= t1:
            frac = (ts - t0) / max(1, t1 - t0)
            return v0 + frac * (v1 - v0)
    return gdp_anchors[-1][1]


def get_macro_buffett_data(force_refresh: bool = False, allow_snapshot: bool = True) -> dict:
    now_ts = int(time.time())
    with _MACRO_BUFFETT_LOCK:
        if not force_refresh and _MACRO_BUFFETT_CACHE["data"] is not None and (time.time() - _MACRO_BUFFETT_CACHE["ts"]) < _MACRO_BUFFETT_TTL:
            return _MACRO_BUFFETT_CACHE["data"]

    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            fut_w5000 = pool.submit(_fetch_yahoo_chart, "^W5000", "1d", "10y")
            fut_gdp = pool.submit(_fetch_worldbank_us_gdp)
            w5000_raw = fut_w5000.result()
            gdp_anchors = fut_gdp.result()

        candles, _, _ = _extract_yahoo_raw_candles(w5000_raw)
        if not candles:
            raise ValueError("No Wilshire 5000 (^W5000) candles returned")

        # Wilshire 5000 Full Cap Index: ~1.04 Billion USD per index point
        pts = []
        times = []
        ratios = []
        for ts, _o, _h, _l, c, _v in candles:
            if c is None or c <= 0:
                continue
            mkt_cap_usd = float(c) * 1.04e9
            gdp_usd = _interpolate_gdp_at(int(ts), gdp_anchors)
            ratio_pct = (mkt_cap_usd / gdp_usd) * 100.0
            times.append(float(ts))
            ratios.append(ratio_pct)
            pts.append({
                "time": int(ts),
                "date": datetime.fromtimestamp(int(ts), tz=timezone.utc).strftime("%Y-%m-%d"),
                "marketCapTrillions": round(mkt_cap_usd / 1e12, 3),
                "gdpTrillions": round(gdp_usd / 1e12, 3),
                "buffettRatioPct": round(ratio_pct, 2),
            })

        # Compute exponential secular trendline over the sample (OLS on log(ratio) vs time)
        n = len(pts)
        if n >= 30:
            t_min = times[0]
            xs = [(t - t_min) / (365.25 * 86400.0) for t in times]
            ys = [math.log(max(10.0, r)) for r in ratios]
            mx = sum(xs) / n
            my = sum(ys) / n
            denom = sum((x - mx) ** 2 for x in xs) or 1.0
            slope = sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / denom
            intercept = my - slope * mx
            for i, p in enumerate(pts):
                trend_val = math.exp(intercept + slope * xs[i])
                detrend_pct = ((p["buffettRatioPct"] - trend_val) / trend_val) * 100.0
                p["trendPct"] = round(trend_val, 2)
                p["detrendedPct"] = round(detrend_pct, 2)
        else:
            for p in pts:
                p["trendPct"] = p["buffettRatioPct"]
                p["detrendedPct"] = 0.0

        latest = pts[-1]
        r_now = latest["buffettRatioPct"]
        det_now = latest["detrendedPct"]
        if r_now < 85.0:
            regime = "SIGNIFICANTLY_UNDERVALUED"
        elif r_now <= 115.0:
            regime = "FAIR_VALUE"
        elif r_now <= 155.0:
            regime = "MODESTLY_OVERVALUED"
        else:
            regime = "STRONGLY_OVERVALUED"

        if det_now <= -15.0:
            det_regime = "UNDERVALUED_VS_TREND"
        elif det_now <= 10.0:
            det_regime = "ON_TREND"
        else:
            det_regime = "ABOVE_TREND"

        payload = {
            "ok": True,
            "symbol": "US_MACRO_BUFFETT",
            "source": "WILSHIRE5000_WORLDBANK",
            "stale": False,
            "updatedAt": now_ts,
            "count": len(pts),
            "summary": {
                "date": latest["date"],
                "buffettRatioPct": latest["buffettRatioPct"],
                "trendPct": latest["trendPct"],
                "detrendedPct": latest["detrendedPct"],
                "marketCapTrillions": latest["marketCapTrillions"],
                "gdpTrillions": latest["gdpTrillions"],
                "regime": regime,
                "detrendedRegime": det_regime,
            },
            "points": pts,
        }
        with _MACRO_BUFFETT_LOCK:
            _MACRO_BUFFETT_CACHE["data"] = payload
            _MACRO_BUFFETT_CACHE["ts"] = time.time()
        return payload

    except Exception as exc:
        with _MACRO_BUFFETT_LOCK:
            if _MACRO_BUFFETT_CACHE["data"] is not None:
                stale_data = dict(_MACRO_BUFFETT_CACHE["data"])
                stale_data["stale"] = True
                stale_data["source"] = "MACRO_BUFFETT_STALE_CACHE"
                stale_data["warning"] = str(exc)
                return stale_data

        if allow_snapshot:
            snap = _load_fundamentals_snapshot()
            macro_snap = snap.get("macro_buffett")
            if macro_snap and macro_snap.get("points"):
                out = dict(macro_snap)
                out["ok"] = True
                out["stale"] = True
                out["source"] = "MACRO_BUFFETT_SNAPSHOT"
                out["warning"] = str(exc)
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


_REFRESH_COOLDOWN_LOCK = threading.Lock()
_REFRESH_COOLDOWN_MAP = {}
_REFRESH_COOLDOWN_SEC = 60.0


def _allow_http_refresh(key: str) -> bool:
    now = time.time()
    with _REFRESH_COOLDOWN_LOCK:
        last = _REFRESH_COOLDOWN_MAP.get(key, 0.0)
        if now - last < _REFRESH_COOLDOWN_SEC:
            return False
        if len(_REFRESH_COOLDOWN_MAP) > 256:
            _REFRESH_COOLDOWN_MAP.clear()
        _REFRESH_COOLDOWN_MAP[key] = now
        return True


def app(environ, start_response):
    query = environ.get("QUERY_STRING", "")
    path_info = (environ.get("PATH_INFO") or "").rstrip("/")
    method = environ.get("REQUEST_METHOD", "GET").upper()
    is_head = (method == "HEAD")
    cors_headers = build_cors_headers(environ, "GET, HEAD, OPTIONS")

    if method == "OPTIONS":
        return wsgi_options_response(start_response, cors_headers)

    if method not in ("GET", "HEAD"):
        return wsgi_method_not_allowed(start_response, "GET, HEAD, OPTIONS", cors_headers)

    qs = parse_qs(query)
    try:
        want_refresh = qs.get("refresh", ["0"])[0].lower() in ("1", "true", "yes")
        route_hint = (qs.get("_route", [""])[0] or "").strip().lower()

        if "macro_buffett" in qs or route_hint == "macro_buffett" or path_info.endswith("/api/macro/buffett"):
            do_refresh = want_refresh and _allow_http_refresh("macro_buffett")
            data = get_macro_buffett_data(force_refresh=do_refresh)
            status = 200 if data.get("ok") else 502
            if status != 200:
                cc = "no-store"
            elif data.get("stale"):
                cc = "public, max-age=120, s-maxage=300"
            else:
                cc = "public, max-age=1800, s-maxage=3600, stale-while-revalidate=86400"
            return wsgi_json_response(
                start_response,
                status,
                data,
                cors_headers=cors_headers,
                extra_headers=[("Cache-Control", cc)],
                head_only=is_head,
            )

        fund_sym = qs.get("fundamentals", [None])[0]
        if not fund_sym and (route_hint == "fundamentals" or path_info.endswith("/api/fundamentals")):
            fund_sym = qs.get("symbol", [None])[0]
        if fund_sym:
            fund_sym = fund_sym.strip().upper()
            if ".." in fund_sym or len(fund_sym) > 80 or (not _is_likely_non_equity_symbol(fund_sym) and not _is_valid_symbol(fund_sym)):
                return wsgi_json_response(
                    start_response,
                    400,
                    {"error": "Invalid symbol format"},
                    cors_headers=cors_headers,
                    extra_headers=[("Cache-Control", "no-store")],
                    head_only=is_head,
                )
            do_refresh = want_refresh and _allow_http_refresh(f"fund:{fund_sym}")
            data = get_stock_fundamentals_data(fund_sym, force_refresh=do_refresh)
            status = 200 if data.get("ok") else 502
            if status != 200:
                cc = "no-store"
            elif data.get("stale"):
                cc = "public, max-age=120, s-maxage=300"
            else:
                cc = "public, max-age=900, s-maxage=3600, stale-while-revalidate=86400"
            return wsgi_json_response(
                start_response,
                status,
                data,
                cors_headers=cors_headers,
                extra_headers=[("Cache-Control", cc)],
                head_only=is_head,
            )

        if "quote" in qs:
            raw_quote = qs.get("quote", [""])[0]
            symbols = [s.strip().upper() for s in raw_quote.split(",") if s.strip()]
            if not symbols or len(symbols) > 150 or not all(_is_valid_symbol(s) for s in symbols):
                return wsgi_json_response(
                    start_response,
                    400,
                    {"error": "Invalid symbols in quote parameter"},
                    cors_headers=cors_headers,
                    extra_headers=[("Cache-Control", "no-store")],
                    head_only=is_head,
                )
            results = get_quotes_batch(symbols)
            return wsgi_json_response(
                start_response,
                200,
                results,
                cors_headers=cors_headers,
                extra_headers=[("Cache-Control", "public, s-maxage=10, stale-while-revalidate=30")],
                head_only=is_head,
            )

        symbol = qs.get("symbol", [None])[0]
        if symbol:
            symbol = symbol.strip().upper()
            if not _is_valid_symbol(symbol):
                return wsgi_json_response(
                    start_response,
                    400,
                    {"error": "Invalid symbol format"},
                    cors_headers=cors_headers,
                    extra_headers=[("Cache-Control", "no-store")],
                    head_only=is_head,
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
                    head_only=is_head,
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
                        head_only=is_head,
                    )
            data = get_klines_data(symbol, interval=interval, range_param=range_param, period2=period2)
            return wsgi_json_response(
                start_response,
                200,
                data,
                cors_headers=cors_headers,
                extra_headers=[("Cache-Control", "public, s-maxage=10, stale-while-revalidate=30")],
                head_only=is_head,
            )

        return wsgi_json_response(
            start_response,
            400,
            {"error": "Missing symbol or quote query parameter"},
            cors_headers=cors_headers,
            extra_headers=[("Cache-Control", "no-store")],
            head_only=is_head,
        )

    except Exception as e:
        return wsgi_json_response(
            start_response,
            502,
            {"error": str(e)},
            cors_headers=cors_headers,
            extra_headers=[("Cache-Control", "no-store")],
            head_only=is_head,
        )
