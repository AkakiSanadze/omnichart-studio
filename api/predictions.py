"""
OmniChart Studio - Prediction Markets Engine & Vercel Serverless Function
Supports:
1. Polymarket (Gamma API for events/markets + CLOB API for price history & orderbook)
2. Kalshi (Trade API v2 for events/markets, candlesticks & orderbook)

All prices are normalized onto a 0 - 100 probability/cent scale (e.g. 68.5 = 68.5% = $0.685)
so chart candlesticks, technical indicators, horizontal drawings, alerts, and paper trading
work uniformly across all prediction contracts. Zero external dependencies (Python stdlib only).
"""

from concurrent.futures import ThreadPoolExecutor
import json
import math
import re
import threading
import time
import urllib.parse
import urllib.request

from api._common import (
    _get_ssl_context,
    build_cors_headers,
    wsgi_json_response,
    wsgi_method_not_allowed,
    wsgi_options_response,
)

USER_AGENT = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36"
)
HEADERS = {"User-Agent": USER_AGENT, "Accept": "application/json"}

POLY_GAMMA_BASE = "https://gamma-api.polymarket.com"
POLY_CLOB_BASE = "https://clob.polymarket.com"
KALSHI_BASE = "https://api.elections.kalshi.com/trade-api/v2"

_RAW_ID_RE = re.compile(r"^[A-Za-z0-9._\-]{1,64}$")
_EXECUTOR = ThreadPoolExecutor(max_workers=6)

_CACHE_LOCK = threading.Lock()
_CACHE = {}
_META_CACHE = {}

_INTERVAL_SEC_MAP = {
    "1m": 60, "3m": 180, "5m": 300, "15m": 900, "30m": 1800, "45m": 2700,
    "1h": 3600, "2h": 7200, "3h": 10800, "4h": 14400, "6h": 21600, "12h": 43200,
    "1d": 86400, "1D": 86400, "3d": 259200, "3D": 259200, "5d": 432000, "5D": 432000,
    "1w": 604800, "1W": 604800, "2w": 1209600, "2W": 1209600,
    "1M": 2592000, "3M": 7776000, "6M": 15552000, "1y": 31536000, "1Y": 31536000,
}

_CAT_KEYWORDS = {
    "CRYPTO": (
        "bitcoin", "btc", "ethereum", "eth", "solana", "sol ", "xrp", "ripple",
        "crypto", "coinbase", "binance", "doge", "sui", "defi", "stablecoin",
        "altcoin", "token", "airdrop", "memecoin", "etf", "microstrategy",
    ),
    "MACRO": (
        "fed", "fomc", "interest rate", "rate cut", "rate hike", "bps", "inflation",
        "cpi", "pce", "gdp", "recession", "unemployment", "payroll", "treasury",
        "powell", "tariff", "central bank", "ecb", "gold", "oil", "s&p", "nasdaq",
        "sp500", "stock", "ipo", "economy", "macro",
    ),
    "POLITICS": (
        "election", "president", "trump", "biden", "harris", "senate", "congress",
        "house", "governor", "prime minister", "parliament", "nato", "ukraine",
        "russia", "china", "taiwan", "israel", "gaza", "ceasefire", "war",
        "supreme court", "pope", "minister", "cabinet", "nominee", "vote",
    ),
    "TECH": (
        "openai", "anthropic", "claude", "gemini", "gpt", "chatgpt", "ai ", "agi",
        "spacex", "mars", "starlink", "elon musk", "tesla", "nvidia", "apple",
        "microsoft", "google", "meta", "amazon", "robot", "quantum", "chip",
    ),
    "SPORTS": (
        "nba", "nfl", "mlb", "nhl", "ufc", "f1", "formula 1", "fifa", "world cup",
        "champions league", "premier league", "la liga", "dota", "cs2", "esports",
        "tennis", "golf", "olympics", "super bowl", "playoffs", "game 1", "game 2",
        "match", "finals", "mvp",
    ),
}


def _http_get_json(url: str, timeout: float = 7.0):
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=timeout, context=_get_ssl_context()) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _cache_get(key: str, ttl: float):
    with _CACHE_LOCK:
        item = _CACHE.get(key)
        if item and (time.time() - item["ts"]) <= ttl:
            return item["data"]
    return None


def _cache_set(key: str, data):
    with _CACHE_LOCK:
        if len(_CACHE) > 256:
            now = time.time()
            expired = [k for k, v in _CACHE.items() if now - v.get("ts", 0) > 120.0]
            for k in expired:
                _CACHE.pop(k, None)
            if len(_CACHE) > 256:
                for k in list(_CACHE.keys())[:64]:
                    _CACHE.pop(k, None)
        _CACHE[key] = {"ts": time.time(), "data": data}
    return data


def _put_meta_cache(meta: dict):
    if not meta or not meta.get("symbol"):
        return
    with _CACHE_LOCK:
        if len(_META_CACHE) > 1000:
            for k in list(_META_CACHE.keys())[:250]:
                _META_CACHE.pop(k, None)
        _META_CACHE[meta["symbol"].upper()] = {"ts": time.time(), "data": meta}


def _get_meta_cache(symbol: str, ttl: float = 120.0):
    with _CACHE_LOCK:
        item = _META_CACHE.get(symbol.upper())
        if item and (time.time() - item["ts"]) <= ttl:
            return item["data"]
    return None


def parse_prediction_symbol(symbol: str):
    """Parse POLY:<id> or KALSHI:<ticker> (plus PM:/KL: aliases) into (provider, raw_id)."""
    if not isinstance(symbol, str):
        return None
    s = symbol.strip()
    if ":" not in s:
        return None
    prefix, rest = s.split(":", 1)
    prefix_up = prefix.upper().strip()
    raw_id = rest.strip()
    if not raw_id or ".." in raw_id or not _RAW_ID_RE.fullmatch(raw_id):
        return None
    if prefix_up in ("POLY", "PM"):
        return ("POLY", raw_id)
    if prefix_up in ("KALSHI", "KL"):
        return ("KALSHI", raw_id.upper())
    return None


def is_prediction_symbol(symbol: str) -> bool:
    return parse_prediction_symbol(symbol) is not None


def normalize_prediction_symbol(symbol: str) -> str:
    parsed = parse_prediction_symbol(symbol)
    if not parsed:
        return (symbol or "").upper().strip()
    prov, raw_id = parsed
    return f"{prov}:{raw_id}"


def _safe_float(val, default: float = 0.0) -> float:
    try:
        v = float(val)
        return v if math.isfinite(v) else default
    except (TypeError, ValueError):
        return default


def _parse_json_list(val) -> list:
    if isinstance(val, list):
        return val
    if isinstance(val, str) and val.strip():
        try:
            parsed = json.loads(val)
            return parsed if isinstance(parsed, list) else []
        except Exception:
            return []
    return []


_CAT_PATTERNS = {
    cat: re.compile(r"\b(?:" + "|".join(re.escape(kw.strip()) for kw in kws) + r")\b", re.IGNORECASE)
    for cat, kws in _CAT_KEYWORDS.items()
}


def _classify_category(text: str, tags: list = None, raw_cat: str = "") -> str:
    parts = [text or "", raw_cat or ""]
    if tags:
        parts.extend(str(t) for t in tags if t)
    blob = " ".join(parts)

    raw_low = (raw_cat or "").lower()
    if "crypto" in raw_low:
        return "CRYPTO"
    if "econom" in raw_low or "financ" in raw_low or "fed" in raw_low:
        return "MACRO"
    if "politic" in raw_low or "elect" in raw_low:
        return "POLITICS"
    if "tech" in raw_low or "science" in raw_low or "ai" in raw_low:
        return "TECH"
    if "sport" in raw_low or "esport" in raw_low:
        return "SPORTS"

    for cat in ("SPORTS", "CRYPTO", "MACRO", "TECH", "POLITICS"):
        if _CAT_PATTERNS[cat].search(blob):
            return cat
    return "OTHER"


def _clamp_pct(val: float) -> float:
    return round(max(0.01, min(99.99, val)), 2)


def _normalize_polymarket_market(m: dict, event_obj: dict = None) -> dict | None:
    mid = str(m.get("id") or "").strip()
    if not mid:
        return None
    clob_ids = _parse_json_list(m.get("clobTokenIds"))
    outcomes = _parse_json_list(m.get("outcomes")) or ["Yes", "No"]
    prices = _parse_json_list(m.get("outcomePrices"))

    yes_dollar = _safe_float(prices[0], -1.0) if len(prices) >= 1 else -1.0
    if yes_dollar < 0:
        last_tp = _safe_float(m.get("lastTradePrice"), -1.0)
        bb = _safe_float(m.get("bestBid"), -1.0)
        ba = _safe_float(m.get("bestAsk"), -1.0)
        if 0.0 <= bb <= 1.0 and 0.0 <= ba <= 1.0:
            yes_dollar = (bb + ba) / 2.0
        elif 0.0 <= last_tp <= 1.0:
            yes_dollar = last_tp
        else:
            yes_dollar = 0.5
    yes_dollar = max(0.0001, min(0.9999, yes_dollar))
    no_dollar = max(0.0001, min(0.9999, 1.0 - yes_dollar))

    yes_pct = round(yes_dollar * 100.0, 2)
    no_pct = round(100.0 - yes_pct, 2)

    bb_raw = _safe_float(m.get("bestBid"), -1.0)
    ba_raw = _safe_float(m.get("bestAsk"), -1.0)
    best_bid_pct = round(bb_raw * 100.0, 2) if 0.0 <= bb_raw <= 1.0 else max(0.01, round(yes_pct - 0.5, 2))
    best_ask_pct = round(ba_raw * 100.0, 2) if 0.0 <= ba_raw <= 1.0 else min(99.99, round(yes_pct + 0.5, 2))

    # Polymarket oneDayPriceChange is expressed in 0..1 share terms -> multiply by 100 for percentage points
    chg_pp = round(_safe_float(m.get("oneDayPriceChange"), 0.0) * 100.0, 2)
    vol_24h = round(_safe_float(m.get("volume24hr"), _safe_float(m.get("volumeNum"), 0.0)), 2)
    total_vol = round(_safe_float(m.get("volume"), 0.0), 2)
    liquidity = round(_safe_float(m.get("liquidity"), _safe_float(m.get("liquidityNum"), 0.0)), 2)

    ev_title = (event_obj or {}).get("title") or m.get("groupItemTitle") or ""
    question = (m.get("question") or ev_title or f"Polymarket #{mid}").strip()
    tags = []
    if event_obj and isinstance(event_obj.get("tags"), list):
        tags = [t.get("label") or t.get("slug") for t in event_obj["tags"] if isinstance(t, dict)]
    cat = _classify_category(f"{question} {ev_title}", tags=tags)

    canon_sym = f"POLY:{mid}"
    slug = (m.get("slug") or (event_obj or {}).get("slug") or "").strip()
    meta = {
        "symbol": canon_sym,
        "provider": "POLYMARKET",
        "rawId": mid,
        "slug": slug,
        "url": f"https://polymarket.com/event/{slug}" if slug else "https://polymarket.com",
        "question": question,
        "eventTitle": ev_title,
        "category": cat,
        "yesOutcome": str(outcomes[0]) if len(outcomes) >= 1 else "Yes",
        "noOutcome": str(outcomes[1]) if len(outcomes) >= 2 else "No",
        "yesPct": yes_pct,
        "noPct": no_pct,
        "yesDollar": round(yes_dollar, 4),
        "noDollar": round(no_dollar, 4),
        "bestBidPct": best_bid_pct,
        "bestAskPct": best_ask_pct,
        "change24hPct": chg_pp,
        "volume24h": vol_24h,
        "totalVolume": total_vol,
        "liquidity": liquidity,
        "endDate": m.get("endDate") or (event_obj or {}).get("endDate") or "",
        "clobTokenId": str(clob_ids[0]) if len(clob_ids) >= 1 else "",
        "noClobTokenId": str(clob_ids[1]) if len(clob_ids) >= 2 else "",
        "seriesTicker": "",
    }
    _put_meta_cache(meta)
    return meta


def _normalize_kalshi_market(m: dict, event_obj: dict = None) -> dict | None:
    ticker = str(m.get("ticker") or "").strip().upper()
    if not ticker:
        return None
    # Skip noisy multi-leg parlay combo collections
    if ticker.startswith("KXMVECROSSCATEGORY") or m.get("mve_collection_ticker"):
        return None

    yb = _safe_float(m.get("yes_bid_dollars"), -1.0)
    ya = _safe_float(m.get("yes_ask_dollars"), -1.0)
    lp = _safe_float(m.get("last_price_dollars"), -1.0)
    prev_p = _safe_float(m.get("previous_price_dollars"), -1.0)

    if 0.0 <= yb <= 1.0 and 0.0 <= ya <= 1.0 and ya >= yb:
        yes_dollar = lp if (yb <= lp <= ya and lp > 0) else (yb + ya) / 2.0
    elif 0.0 <= lp <= 1.0:
        yes_dollar = lp
    else:
        yes_dollar = 0.5

    yes_dollar = max(0.0001, min(0.9999, yes_dollar))
    no_dollar = max(0.0001, min(0.9999, 1.0 - yes_dollar))
    yes_pct = round(yes_dollar * 100.0, 2)
    no_pct = round(100.0 - yes_pct, 2)

    best_bid_pct = round(yb * 100.0, 2) if 0.0 <= yb <= 1.0 else max(0.01, round(yes_pct - 1.0, 2))
    best_ask_pct = round(ya * 100.0, 2) if 0.0 <= ya <= 1.0 else min(99.99, round(yes_pct + 1.0, 2))

    chg_pp = round((yes_dollar - prev_p) * 100.0, 2) if 0.0 <= prev_p <= 1.0 else 0.0
    vol_24h = round(_safe_float(m.get("volume_24h_fp"), _safe_float(m.get("volume_24h"), 0.0)), 2)
    total_vol = round(_safe_float(m.get("volume_fp"), _safe_float(m.get("volume"), 0.0)), 2)
    oi = _safe_float(m.get("open_interest_fp"), 0.0)
    liq_dollars = _safe_float(m.get("liquidity_dollars"), -1.0)
    liquidity = round(liq_dollars if liq_dollars >= 0 else oi, 2)

    ev_title = (event_obj or {}).get("title") or ""
    subtitle = (m.get("yes_sub_title") or m.get("subtitle") or "").strip()
    raw_title = (m.get("title") or ev_title or ticker).strip()
    if subtitle and subtitle.lower() not in raw_title.lower() and subtitle != "::":
        question = f"{raw_title} ({subtitle})"
    else:
        question = raw_title

    ev_ticker = (event_obj or {}).get("event_ticker") or m.get("event_ticker") or ""
    series_ticker = (
        (event_obj or {}).get("series_ticker")
        or m.get("series_ticker")
        or (ev_ticker.split("-")[0] if ev_ticker else ticker.split("-")[0])
    )
    raw_cat = (event_obj or {}).get("category") or m.get("category") or ""
    cat = _classify_category(f"{question} {ev_title}", raw_cat=raw_cat)

    canon_sym = f"KALSHI:{ticker}"
    meta = {
        "symbol": canon_sym,
        "provider": "KALSHI",
        "rawId": ticker,
        "slug": ev_ticker or ticker,
        "url": f"https://kalshi.com/markets/{series_ticker.lower()}" if series_ticker else "https://kalshi.com",
        "question": question,
        "eventTitle": ev_title,
        "category": cat,
        "yesOutcome": subtitle or "Yes",
        "noOutcome": (m.get("no_sub_title") or "No").strip(),
        "yesPct": yes_pct,
        "noPct": no_pct,
        "yesDollar": round(yes_dollar, 4),
        "noDollar": round(no_dollar, 4),
        "bestBidPct": best_bid_pct,
        "bestAskPct": best_ask_pct,
        "change24hPct": chg_pp,
        "volume24h": vol_24h,
        "totalVolume": total_vol,
        "liquidity": liquidity,
        "endDate": m.get("close_time") or m.get("expiration_time") or "",
        "clobTokenId": "",
        "noClobTokenId": "",
        "seriesTicker": series_ticker,
    }
    _put_meta_cache(meta)
    return meta


def _fetch_polymarket_events(limit: int = 50) -> list:
    url = f"{POLY_GAMMA_BASE}/events?active=true&closed=false&order=volume24hr&ascending=false&limit={int(limit)}"
    events = _http_get_json(url, timeout=8.0)
    if not isinstance(events, list):
        return []
    out = []
    seen = set()
    for ev in events:
        if not isinstance(ev, dict):
            continue
        mkts = ev.get("markets") or []
        # Take top active contracts per event to keep list diverse and high-signal
        valid_mkts = []
        for m in mkts:
            if not isinstance(m, dict) or m.get("closed") or m.get("archived"):
                continue
            norm = _normalize_polymarket_market(m, event_obj=ev)
            if not norm or norm["symbol"] in seen:
                continue
            # Skip already-resolved or ultra-longshot placeholder outcomes (< 0.4% or > 99.6%)
            if norm["yesPct"] < 0.4 or norm["yesPct"] > 99.6:
                continue
            valid_mkts.append(norm)
        valid_mkts.sort(key=lambda x: (x["volume24h"], x["liquidity"]), reverse=True)
        for item in valid_mkts[:3]:
            seen.add(item["symbol"])
            out.append(item)
    return out


def _fetch_kalshi_events(limit: int = 60) -> list:
    url = f"{KALSHI_BASE}/events?status=open&with_nested_markets=true&limit={int(limit)}"
    data = _http_get_json(url, timeout=8.0)
    events = data.get("events") if isinstance(data, dict) else []
    if not isinstance(events, list):
        return []
    out = []
    seen = set()
    for ev in events:
        if not isinstance(ev, dict):
            continue
        mkts = ev.get("markets") or []
        valid_mkts = []
        for m in mkts:
            if not isinstance(m, dict):
                continue
            status = str(m.get("status") or "").lower()
            if status and status not in ("open", "active"):
                continue
            norm = _normalize_kalshi_market(m, event_obj=ev)
            if not norm or norm["symbol"] in seen:
                continue
            valid_mkts.append(norm)
        valid_mkts.sort(key=lambda x: (x["volume24h"], x["totalVolume"], x["liquidity"]), reverse=True)
        for item in valid_mkts[:3]:
            seen.add(item["symbol"])
            out.append(item)
    return out


def list_prediction_markets(
    provider: str = "all",
    category: str = "all",
    query: str = "",
    sort: str = "volume",
    limit: int = 60,
    force_refresh: bool = False,
) -> dict:
    prov_norm = (provider or "all").strip().upper()
    cat_norm = (category or "all").strip().upper()
    q_norm = (query or "").strip().lower()
    sort_norm = (sort or "volume").strip().lower()
    lim = max(1, min(200, int(limit or 60)))

    cache_key = f"pred:list:{prov_norm}"
    raw_list = None if force_refresh else _cache_get(cache_key, ttl=45.0)
    errors = {}

    if raw_list is None:
        raw_list = []
        f_poly = _EXECUTOR.submit(_fetch_polymarket_events, 50) if prov_norm in ("ALL", "POLY", "POLYMARKET") else None
        f_kalshi = _EXECUTOR.submit(_fetch_kalshi_events, 60) if prov_norm in ("ALL", "KALSHI") else None

        if f_poly is not None:
            try:
                raw_list.extend(f_poly.result())
            except Exception as exc:
                errors["polymarket"] = str(exc)
        if f_kalshi is not None:
            try:
                raw_list.extend(f_kalshi.result())
            except Exception as exc:
                errors["kalshi"] = str(exc)

        if raw_list:
            _cache_set(cache_key, raw_list)

    filtered = []
    for m in raw_list:
        if cat_norm != "ALL" and m.get("category") != cat_norm:
            continue
        if q_norm:
            hay = f"{m.get('symbol', '')} {m.get('question', '')} {m.get('eventTitle', '')} {m.get('category', '')}".lower()
            if q_norm not in hay:
                continue
        filtered.append(m)

    if sort_norm == "liquidity":
        filtered.sort(key=lambda x: (x.get("liquidity", 0), x.get("volume24h", 0)), reverse=True)
    elif sort_norm == "odds":
        filtered.sort(key=lambda x: x.get("yesPct", 0), reverse=True)
    elif sort_norm == "change":
        filtered.sort(key=lambda x: abs(x.get("change24hPct", 0)), reverse=True)
    elif sort_norm == "ending":
        filtered.sort(key=lambda x: x.get("endDate") or "9999-12-31")
    else:
        filtered.sort(key=lambda x: (x.get("volume24h", 0), x.get("totalVolume", 0), x.get("liquidity", 0)), reverse=True)

    return {
        "ok": True,
        "count": len(filtered[:lim]),
        "totalMatched": len(filtered),
        "markets": filtered[:lim],
        "errors": errors or None,
    }


def fetch_prediction_market_meta(symbol: str, force_refresh: bool = False) -> dict | None:
    parsed = parse_prediction_symbol(symbol)
    if not parsed:
        return None
    prov, raw_id = parsed
    canon_sym = f"{prov}:{raw_id}"

    if not force_refresh:
        cached = _get_meta_cache(canon_sym, ttl=120.0)
        if cached:
            return cached

    if prov == "POLY":
        try:
            url = f"{POLY_GAMMA_BASE}/markets/{urllib.parse.quote(raw_id, safe='')}"
            data = _http_get_json(url, timeout=6.0)
            if isinstance(data, dict) and data.get("id"):
                ev = (data.get("events") or [None])[0] if isinstance(data.get("events"), list) else None
                return _normalize_polymarket_market(data, event_obj=ev)
        except Exception:
            pass
        if not raw_id.isdigit():
            try:
                slug_url = f"{POLY_GAMMA_BASE}/markets?slug={urllib.parse.quote(raw_id, safe='')}"
                slug_data = _http_get_json(slug_url, timeout=6.0)
                if isinstance(slug_data, list) and slug_data and isinstance(slug_data[0], dict) and slug_data[0].get("id"):
                    mkt = slug_data[0]
                    ev = (mkt.get("events") or [None])[0] if isinstance(mkt.get("events"), list) else None
                    return _normalize_polymarket_market(mkt, event_obj=ev)
            except Exception:
                pass
    elif prov == "KALSHI":
        try:
            url = f"{KALSHI_BASE}/markets/{urllib.parse.quote(raw_id, safe='')}"
            data = _http_get_json(url, timeout=6.0)
            mkt = data.get("market") if isinstance(data, dict) else None
            if isinstance(mkt, dict) and mkt.get("ticker"):
                return _normalize_kalshi_market(mkt)
        except Exception:
            pass
    return _get_meta_cache(canon_sym, ttl=86400.0)


def _bucket_points_to_candles(points: list, step_sec: int, end_time_sec: int = None) -> list:
    """Convert raw [(ts_sec, prob_pct)] points into OHLCV candles on 0 - 100 scale."""
    if not points:
        return []
    pts = sorted(points, key=lambda x: x[0])
    if end_time_sec is not None:
        pts = [p for p in pts if p[0] <= end_time_sec]
    if not pts:
        return []

    buckets = {}
    order = []
    for ts, price in pts:
        b_ts = (int(ts) // step_sec) * step_sec
        if b_ts not in buckets:
            buckets[b_ts] = []
            order.append(b_ts)
        buckets[b_ts].append(_clamp_pct(price))

    candles = []
    prev_close = None
    for b_ts in order:
        vals = buckets[b_ts]
        o = prev_close if prev_close is not None else vals[0]
        c = vals[-1]
        h = max(o, max(vals))
        l = min(o, min(vals))
        vol = round(max(1.0, len(vals) * 15.0), 2)
        candles.append({
            "time": b_ts,
            "open": round(o, 2),
            "high": round(h, 2),
            "low": round(l, 2),
            "close": round(c, 2),
            "volume": vol,
        })
        prev_close = c
    return candles


def _synthetic_prediction_candles(symbol: str, interval: str, limit: int, anchor_pct: float = 50.0) -> list:
    step = _INTERVAL_SEC_MAP.get(interval, 3600)
    now_ts = (int(time.time()) // step) * step
    seed = sum(ord(ch) for ch in symbol) % 97
    cur = _clamp_pct(anchor_pct)
    candles = []
    # Walk backwards deterministically from anchor_pct so final bar reflects current probability
    rev_vals = [cur]
    for i in range(1, limit):
        delta = 1.6 * math.sin((i + seed) * 0.35) + 0.7 * math.cos((i * 0.7) + seed)
        cur = _clamp_pct(cur - delta * 0.4)
        rev_vals.append(cur)
    rev_vals.reverse()

    prev_c = rev_vals[0]
    for idx, val in enumerate(rev_vals):
        t = now_ts - (len(rev_vals) - 1 - idx) * step
        o = prev_c
        c = val
        wick = 0.45 + 0.35 * abs(math.sin(idx + seed))
        h = _clamp_pct(max(o, c) + wick)
        l = _clamp_pct(min(o, c) - wick)
        candles.append({
            "time": t,
            "open": round(o, 2),
            "high": round(h, 2),
            "low": round(l, 2),
            "close": round(c, 2),
            "volume": round(120.0 + 80.0 * abs(math.sin(idx * 0.5)), 2),
        })
        prev_c = c
    return candles


def _poly_history_params(interval: str) -> tuple[str, int]:
    raw = (interval or "1h").strip()
    if raw in ("1M", "3M", "6M", "1y", "1Y"):
        return ("max", 60)
    low = raw.lower()
    if low in ("1m", "3m", "5m"):
        return ("1d", 1)
    if low in ("15m", "30m", "45m"):
        return ("1w", 5)
    if low in ("1h", "2h", "3h"):
        return ("1m", 15)
    return ("max", 60)


def fetch_prediction_klines(symbol: str, interval: str = "1h", limit: int = 500, end_time: int = None) -> dict:
    canon_sym = normalize_prediction_symbol(symbol)
    parsed = parse_prediction_symbol(canon_sym)
    if not parsed:
        raise ValueError(f"Invalid prediction market symbol: {symbol}")
    prov, raw_id = parsed

    lim = max(1, min(1000, int(limit or 500)))
    tf = (interval or "1h").strip()
    step_sec = _INTERVAL_SEC_MAP.get(tf, _INTERVAL_SEC_MAP.get(tf.lower(), 3600))

    end_time_sec = None
    if end_time is not None:
        try:
            et_v = int(float(end_time))
            end_time_sec = et_v // 1000 if et_v > 100_000_000_000 else et_v
        except (TypeError, ValueError):
            end_time_sec = None

    cache_key = f"pred:klines:{canon_sym}:{tf}:{lim}:{end_time_sec or ''}"
    cached = _cache_get(cache_key, ttl=12.0)
    if cached:
        return cached

    meta = fetch_prediction_market_meta(canon_sym)
    provider_ok = False
    candles = []
    source_name = "POLYMARKET" if prov == "POLY" else "KALSHI"

    if prov == "POLY" and meta and meta.get("clobTokenId"):
        hist_iv, fidelity = _poly_history_params(tf)
        token_id = meta["clobTokenId"]
        try:
            url = f"{POLY_CLOB_BASE}/prices-history?market={urllib.parse.quote(token_id, safe='')}&interval={hist_iv}&fidelity={fidelity}"
            data = _http_get_json(url, timeout=7.0)
            history = data.get("history") if isinstance(data, dict) else []
            if isinstance(history, list):
                provider_ok = True
                pts = [
                    (int(row["t"]), _safe_float(row["p"], 0.5) * 100.0)
                    for row in history
                    if isinstance(row, dict) and row.get("t") is not None and row.get("p") is not None
                ]
                if not end_time_sec and meta.get("yesPct") is not None:
                    now_ts = int(time.time())
                    if not pts or now_ts > pts[-1][0]:
                        pts.append((now_ts, float(meta["yesPct"])))
                candles = _bucket_points_to_candles(pts, step_sec, end_time_sec=end_time_sec)
        except Exception:
            pass

    elif prov == "KALSHI":
        series_ticker = (meta or {}).get("seriesTicker") or raw_id.split("-")[0]
        if step_sec <= 1800:
            p_int = 1
            lookback = 86400 * 3
        elif step_sec <= 43200:
            p_int = 60
            lookback = 86400 * 45
        else:
            p_int = 1440
            lookback = 86400 * 365

        end_ts = end_time_sec or int(time.time())
        start_ts = max(0, end_ts - lookback)
        try:
            url = (
                f"{KALSHI_BASE}/series/{urllib.parse.quote(series_ticker, safe='')}/markets/{urllib.parse.quote(raw_id, safe='')}"
                f"/candlesticks?start_ts={start_ts}&end_ts={end_ts}&period_interval={p_int}"
            )
            data = _http_get_json(url, timeout=7.0)
            cs = data.get("candlesticks") if isinstance(data, dict) else []
            if isinstance(cs, list):
                provider_ok = True
                raw_bars = []
                prev_close = None
                for row in cs:
                    if not isinstance(row, dict) or not row.get("end_period_ts"):
                        continue
                    ts = int(row["end_period_ts"])
                    if end_time_sec is not None and ts > end_time_sec:
                        continue
                    pr = row.get("price") or {}
                    yb = row.get("yes_bid") or {}
                    ya = row.get("yes_ask") or {}

                    c_raw = _safe_float(pr.get("close_dollars"), -1.0)
                    o_raw = _safe_float(pr.get("open_dollars"), -1.0)
                    h_raw = _safe_float(pr.get("high_dollars"), -1.0)
                    l_raw = _safe_float(pr.get("low_dollars"), -1.0)

                    if c_raw >= 0:
                        c_pct = _clamp_pct(c_raw * 100.0)
                        o_pct = _clamp_pct((o_raw if o_raw >= 0 else c_raw) * 100.0)
                        h_pct = _clamp_pct((h_raw if h_raw >= 0 else max(o_raw, c_raw)) * 100.0)
                        l_pct = _clamp_pct((l_raw if l_raw >= 0 else min(o_raw, c_raw)) * 100.0)
                    else:
                        bid_c = _safe_float(yb.get("close_dollars"), -1.0)
                        ask_c = _safe_float(ya.get("close_dollars"), -1.0)
                        prev_d = _safe_float(pr.get("previous_dollars"), -1.0)
                        if bid_c >= 0 and ask_c >= 0:
                            mid = ((bid_c + ask_c) / 2.0) * 100.0
                        elif prev_d >= 0:
                            mid = prev_d * 100.0
                        elif prev_close is not None:
                            mid = prev_close
                        else:
                            continue
                        c_pct = _clamp_pct(mid)
                        o_pct = prev_close if prev_close is not None else c_pct
                        h_pct = max(o_pct, c_pct)
                        l_pct = min(o_pct, c_pct)

                    if prev_close is not None:
                        o_pct = prev_close
                        h_pct = max(h_pct, o_pct, c_pct)
                        l_pct = min(l_pct, o_pct, c_pct)

                    raw_bars.append({
                        "time": ts,
                        "open": round(o_pct, 2),
                        "high": round(h_pct, 2),
                        "low": round(l_pct, 2),
                        "close": round(c_pct, 2),
                        "volume": round(max(0.0, _safe_float(row.get("volume_fp"), 0.0)), 2),
                    })
                    prev_close = c_pct

                if step_sec > p_int * 60 and len(raw_bars) > 1:
                    grouped = {}
                    g_order = []
                    for bar in raw_bars:
                        bk = (bar["time"] // step_sec) * step_sec
                        if bk not in grouped:
                            grouped[bk] = []
                            g_order.append(bk)
                        grouped[bk].append(bar)
                    candles = [
                        {
                            "time": bk,
                            "open": grouped[bk][0]["open"],
                            "high": max(x["high"] for x in grouped[bk]),
                            "low": min(x["low"] for x in grouped[bk]),
                            "close": grouped[bk][-1]["close"],
                            "volume": round(sum(x["volume"] for x in grouped[bk]), 2),
                        }
                        for bk in g_order
                    ]
                else:
                    candles = raw_bars
        except Exception:
            pass

    if candles:
        return _cache_set(cache_key, {
            "symbol": canon_sym,
            "interval": tf,
            "source": source_name,
            "candles": candles[-lim:],
            "meta": meta,
        })

    if end_time_sec is not None and provider_ok:
        return _cache_set(cache_key, {
            "symbol": canon_sym,
            "interval": tf,
            "source": source_name,
            "candles": [],
            "endOfHistory": True,
            "meta": meta,
        })

    anchor = float((meta or {}).get("yesPct") or 50.0)
    synth = _synthetic_prediction_candles(canon_sym, tf, min(lim, 240), anchor_pct=anchor)
    return _cache_set(cache_key, {
        "symbol": canon_sym,
        "interval": tf,
        "source": "SYNTHETIC_FALLBACK",
        "candles": synth,
        "meta": meta,
    })


def analyze_prediction_orderbook(symbol: str, bids: list, asks: list, source: str = "POLYMARKET", limit: int = 100) -> dict:
    total_bid_qty = sum(b[1] for b in bids)
    total_ask_qty = sum(a[1] for a in asks)
    total_bid_usd = sum((b[0] / 100.0) * b[1] for b in bids)
    total_ask_usd = sum((a[0] / 100.0) * a[1] for a in asks)
    denom = total_bid_usd + total_ask_usd
    imbalance = ((total_bid_usd - total_ask_usd) / denom) if denom > 0 else 0.0

    top_bids = sorted(bids, key=lambda x: (x[0] / 100.0) * x[1], reverse=True)[:16]
    top_asks = sorted(asks, key=lambda x: (x[0] / 100.0) * x[1], reverse=True)[:16]

    best_bid = bids[0][0] if bids else 0.0
    best_ask = asks[0][0] if asks else 0.0
    spread = best_ask - best_bid if (best_ask and best_bid) else 0.0
    mid_price = ((best_bid + best_ask) / 2.0) if (best_bid and best_ask) else 0.0
    spread_pct = round((spread / mid_price) * 100.0, 4) if mid_price > 0 else 0.0
    avg_level_usd = (denom / max(1, len(bids) + len(asks))) if denom > 0 else 0.0
    whale_threshold = round(avg_level_usd * 3.5, 2)

    return {
        "symbol": symbol,
        "source": source,
        "nativeTick": 0.1,
        "bestBid": best_bid,
        "bestAsk": best_ask,
        "spread": round(spread, 4),
        "spreadPct": spread_pct,
        "whaleThreshold": whale_threshold,
        "totalBidQty": round(total_bid_qty, 4),
        "totalAskQty": round(total_ask_qty, 4),
        "totalBidUsd": round(total_bid_usd, 2),
        "totalAskUsd": round(total_ask_usd, 2),
        "imbalance": round(imbalance, 4),
        "bidWalls": [{"price": p, "qty": q, "usd": round((p / 100.0) * q, 2)} for p, q in top_bids],
        "askWalls": [{"price": p, "qty": q, "usd": round((p / 100.0) * q, 2)} for p, q in top_asks],
        "bids": bids[:limit],
        "asks": asks[:limit],
    }


def fetch_prediction_orderbook(symbol: str, limit: int = 100) -> dict | None:
    canon_sym = normalize_prediction_symbol(symbol)
    parsed = parse_prediction_symbol(canon_sym)
    if not parsed:
        return None
    prov, raw_id = parsed
    lim = max(1, min(500, int(limit or 100)))
    meta = fetch_prediction_market_meta(canon_sym)

    bids, asks = [], []
    source_name = "POLYMARKET" if prov == "POLY" else "KALSHI"

    if prov == "POLY" and meta and meta.get("clobTokenId"):
        try:
            url = f"{POLY_CLOB_BASE}/book?token_id={urllib.parse.quote(meta['clobTokenId'], safe='')}"
            data = _http_get_json(url, timeout=6.0)
            for b in (data.get("bids") or []):
                p = _safe_float(b.get("price") if isinstance(b, dict) else b[0], -1.0)
                s = _safe_float(b.get("size") if isinstance(b, dict) else b[1], 0.0)
                if 0.0 < p < 1.0 and s > 0:
                    bids.append([round(p * 100.0, 2), round(s, 2)])
            for a in (data.get("asks") or []):
                p = _safe_float(a.get("price") if isinstance(a, dict) else a[0], -1.0)
                s = _safe_float(a.get("size") if isinstance(a, dict) else a[1], 0.0)
                if 0.0 < p < 1.0 and s > 0:
                    asks.append([round(p * 100.0, 2), round(s, 2)])
        except Exception:
            pass
    elif prov == "KALSHI":
        try:
            url = f"{KALSHI_BASE}/markets/{urllib.parse.quote(raw_id, safe='')}/orderbook"
            data = _http_get_json(url, timeout=6.0)
            ob_fp = data.get("orderbook_fp") or data.get("orderbook") or {}
            for row in (ob_fp.get("yes_dollars") or []):
                p = _safe_float(row[0], -1.0)
                s = _safe_float(row[1], 0.0)
                if 0.0 < p < 1.0 and s > 0:
                    bids.append([round(p * 100.0, 2), round(s, 2)])
            # Buying NO at no_p is equivalent to selling YES at (1 - no_p)
            for row in (ob_fp.get("no_dollars") or []):
                no_p = _safe_float(row[0], -1.0)
                s = _safe_float(row[1], 0.0)
                if 0.0 < no_p < 1.0 and s > 0:
                    asks.append([round((1.0 - no_p) * 100.0, 2), round(s, 2)])
        except Exception:
            pass

    bids.sort(key=lambda x: x[0], reverse=True)
    asks.sort(key=lambda x: x[0])

    if not bids and not asks:
        mid = float((meta or {}).get("yesPct") or 50.0)
        bids = [[_clamp_pct(mid - (i + 1) * 0.5), round(50.0 + i * 25.0, 2)] for i in range(15)]
        asks = [[_clamp_pct(mid + (i + 1) * 0.5), round(50.0 + i * 25.0, 2)] for i in range(15)]
        source_name = "SYNTHETIC"

    return {
        "symbol": canon_sym,
        "source": source_name,
        "bids": bids[:lim],
        "asks": asks[:lim],
        "meta": meta,
    }


def fetch_prediction_quote(symbol: str) -> dict:
    canon_sym = normalize_prediction_symbol(symbol)
    meta = fetch_prediction_market_meta(canon_sym)
    if not meta:
        return {
            "symbol": canon_sym,
            "price": None,
            "changePct": None,
            "high24h": None,
            "low24h": None,
            "volume24h": None,
        }
    yes_pct = meta["yesPct"]
    chg = meta.get("change24hPct") or 0.0
    return {
        "symbol": canon_sym,
        "price": yes_pct,
        "changePct": chg,
        "high24h": _clamp_pct(max(yes_pct, yes_pct + abs(chg) * 0.5)),
        "low24h": _clamp_pct(min(yes_pct, yes_pct - abs(chg) * 0.5)),
        "volume24h": meta.get("volume24h", 0.0),
        "display_name": meta.get("question") or canon_sym,
        "source": meta.get("provider", "POLYMARKET"),
        "category": "PREDICTIONS",
        "predictionMeta": meta,
    }


def get_prediction_confluence(symbol: str = "") -> dict:
    """Return Macro/Fed and asset-specific Prediction Markets for AI Studio confluence."""
    sym_up = (symbol or "").upper().strip()
    cache_key = f"pred:conf:{sym_up}"
    cached = _cache_get(cache_key, ttl=60.0)
    if cached:
        return cached

    res = list_prediction_markets(provider="all", category="all", sort="volume", limit=160)
    markets = [m for m in (res.get("markets") or []) if 0.5 <= m.get("yesPct", 0) <= 99.5]

    macro_only = [m for m in markets if m.get("category") == "MACRO"]
    politics_only = [m for m in markets if m.get("category") == "POLITICS"]
    macro = (macro_only + politics_only)[:5]

    asset_tokens = []
    if "BTC" in sym_up:
        asset_tokens = ["bitcoin", "btc", "crypto", "microstrategy"]
    elif "ETH" in sym_up:
        asset_tokens = ["ethereum", "eth", "crypto"]
    elif "SOL" in sym_up:
        asset_tokens = ["solana", "sol", "crypto"]
    elif any(k in sym_up for k in ("NVDA", "SMCI", "AMD", "AVGO", "TSM")):
        asset_tokens = ["nvidia", "ai ", "openai", "anthropic", "chip"]
    elif any(k in sym_up for k in ("TSLA", "SPCX")):
        asset_tokens = ["tesla", "spacex", "elon", "mars", "starlink"]
    elif any(k in sym_up for k in ("AAPL", "MSFT", "GOOGL", "META", "AMZN")):
        asset_tokens = ["apple", "microsoft", "google", "meta", "amazon", "ai "]
    elif "GC=F" in sym_up or "GOLD" in sym_up:
        asset_tokens = ["gold", "fed", "inflation", "rate"]
    elif "CL=F" in sym_up or "BZ=F" in sym_up:
        asset_tokens = ["oil", "opec", "ceasefire", "russia", "iran"]
    else:
        clean_base = re.sub(r"(USDT|USDC|BUSD|FDUSD|USD|=X|=F|\.L)$", "", sym_up).lower()
        if len(clean_base) >= 2:
            asset_tokens = [clean_base]

    asset_specific = []
    if asset_tokens:
        for m in markets:
            blob = f"{m.get('question', '')} {m.get('eventTitle', '')}".lower()
            if any(tok in blob for tok in asset_tokens):
                asset_specific.append(m)
            if len(asset_specific) >= 5:
                break

    liquid_movers = [m for m in markets if m.get("volume24h", 0) >= 500] or markets
    top_movers = sorted(liquid_movers, key=lambda x: abs(x.get("change24hPct", 0)), reverse=True)[:4]
    payload = {
        "ok": True,
        "symbol": sym_up,
        "macro": macro,
        "assetSpecific": asset_specific,
        "topMovers": top_movers,
    }
    return _cache_set(cache_key, payload)


def app(environ, start_response):
    method = environ.get("REQUEST_METHOD", "GET").upper()
    cors_headers = build_cors_headers(environ, "GET, HEAD, OPTIONS")

    if method == "OPTIONS":
        return wsgi_options_response(start_response, cors_headers)
    if method not in ("GET", "HEAD"):
        return wsgi_method_not_allowed(start_response, "GET, HEAD, OPTIONS", cors_headers)

    qs = urllib.parse.parse_qs(environ.get("QUERY_STRING", ""))
    action = (qs.get("action", ["list"])[0] or "list").strip().lower()
    is_head = (method == "HEAD")

    def _parse_int_param(name: str, default_val: int) -> int:
        raw = qs.get(name, [None])[0]
        if raw is None or raw == "":
            return default_val
        return int(raw)

    try:
        if action == "list":
            try:
                lim = max(1, min(200, _parse_int_param("limit", 60)))
            except (TypeError, ValueError):
                return wsgi_json_response(
                    start_response, 400, {"error": "Invalid limit parameter"},
                    cors_headers=cors_headers, extra_headers=[("Cache-Control", "no-store")], head_only=is_head,
                )
            data = list_prediction_markets(
                provider=qs.get("provider", ["all"])[0],
                category=qs.get("category", ["all"])[0],
                query=qs.get("q", [""])[0],
                sort=qs.get("sort", ["volume"])[0],
                limit=lim,
                force_refresh=qs.get("refresh", ["0"])[0].lower() in ("1", "true", "yes"),
            )
            return wsgi_json_response(
                start_response, 200, data, cors_headers=cors_headers,
                extra_headers=[("Cache-Control", "public, max-age=15, s-maxage=30")], head_only=is_head,
            )

        if action == "klines":
            sym = qs.get("symbol", [""])[0]
            if not is_prediction_symbol(sym):
                return wsgi_json_response(
                    start_response, 400, {"error": "Invalid prediction symbol"},
                    cors_headers=cors_headers, extra_headers=[("Cache-Control", "no-store")], head_only=is_head,
                )
            try:
                lim = max(1, min(1500, _parse_int_param("limit", 500)))
            except (TypeError, ValueError):
                return wsgi_json_response(
                    start_response, 400, {"error": "Invalid limit parameter"},
                    cors_headers=cors_headers, extra_headers=[("Cache-Control", "no-store")], head_only=is_head,
                )
            data = fetch_prediction_klines(
                symbol=sym,
                interval=qs.get("interval", ["1h"])[0],
                limit=lim,
                end_time=qs.get("endTime", [None])[0],
            )
            return wsgi_json_response(
                start_response, 200, data, cors_headers=cors_headers,
                extra_headers=[("Cache-Control", "public, max-age=10, s-maxage=20")], head_only=is_head,
            )

        if action == "orderbook":
            sym = qs.get("symbol", [""])[0]
            if not is_prediction_symbol(sym):
                return wsgi_json_response(
                    start_response, 400, {"error": "Invalid prediction symbol"},
                    cors_headers=cors_headers, extra_headers=[("Cache-Control", "no-store")], head_only=is_head,
                )
            try:
                lim = max(1, min(500, _parse_int_param("limit", 100)))
            except (TypeError, ValueError):
                return wsgi_json_response(
                    start_response, 400, {"error": "Invalid limit parameter"},
                    cors_headers=cors_headers, extra_headers=[("Cache-Control", "no-store")], head_only=is_head,
                )
            raw_ob = fetch_prediction_orderbook(sym, limit=lim)
            analyzed = analyze_prediction_orderbook(
                raw_ob["symbol"], raw_ob["bids"], raw_ob["asks"],
                source=raw_ob["source"], limit=lim,
            )
            if raw_ob.get("meta"):
                analyzed["meta"] = raw_ob["meta"]
            return wsgi_json_response(
                start_response, 200, analyzed, cors_headers=cors_headers,
                extra_headers=[("Cache-Control", "no-store")], head_only=is_head,
            )

        if action == "quote":
            raw_syms = qs.get("symbols", [None])[0]
            if raw_syms:
                syms = [s.strip() for s in raw_syms.split(",") if is_prediction_symbol(s)]
                futs = [_EXECUTOR.submit(fetch_prediction_quote, s) for s in syms[:30]]
                quotes = [f.result() for f in futs]
                return wsgi_json_response(
                    start_response, 200, quotes, cors_headers=cors_headers,
                    extra_headers=[("Cache-Control", "public, max-age=10, s-maxage=15")], head_only=is_head,
                )
            sym = qs.get("symbol", [""])[0]
            if not is_prediction_symbol(sym):
                return wsgi_json_response(
                    start_response, 400, {"error": "Invalid prediction symbol"},
                    cors_headers=cors_headers, extra_headers=[("Cache-Control", "no-store")], head_only=is_head,
                )
            data = fetch_prediction_quote(sym)
            return wsgi_json_response(
                start_response, 200, data, cors_headers=cors_headers,
                extra_headers=[("Cache-Control", "public, max-age=10, s-maxage=15")], head_only=is_head,
            )

        if action == "confluence":
            sym = (qs.get("symbol", [""])[0] or "").strip()
            if sym and (".." in sym or (not is_prediction_symbol(sym) and not re.match(r"^[A-Za-z0-9._=\-^]{1,20}$", sym))):
                return wsgi_json_response(
                    start_response, 400, {"error": "Invalid symbol parameter"},
                    cors_headers=cors_headers, extra_headers=[("Cache-Control", "no-store")], head_only=is_head,
                )
            data = get_prediction_confluence(sym)
            return wsgi_json_response(
                start_response, 200, data, cors_headers=cors_headers,
                extra_headers=[("Cache-Control", "public, max-age=15, s-maxage=30")], head_only=is_head,
            )

        return wsgi_json_response(
            start_response, 400, {"error": f"Unknown action: {action}"},
            cors_headers=cors_headers, extra_headers=[("Cache-Control", "no-store")], head_only=is_head,
        )
    except Exception as exc:
        return wsgi_json_response(
            start_response, 500, {"error": str(exc)},
            cors_headers=cors_headers, extra_headers=[("Cache-Control", "no-store")], head_only=is_head,
        )
