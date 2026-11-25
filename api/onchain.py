"""
Vercel Serverless Function: Bitcoin Long-Term Holder (LTH) On-Chain Proxy
Fetches daily LTH supply, circulating supply, and BTC issuance from BGeometrics
with in-memory + CDN caching and graceful snapshot fallback on rate limits (429).
Zero external dependencies (Python stdlib only).
"""

import json
import os
import threading
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

from api._common import (
    _get_ssl_context,
    build_cors_headers,
    wsgi_json_response,
    wsgi_method_not_allowed,
    wsgi_options_response,
)

CACHE_TTL = 12 * 3600  # 12h in-memory TTL -> stays well under BGeometrics 15/day limit
REFRESH_COOLDOWN = 60.0  # minimum seconds between ?refresh=1 upstream hits
_CACHE_LOCK = threading.Lock()
_CACHE_DATA = None
_CACHE_TS = 0.0
_LAST_REFRESH_TS = 0.0

_BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_SNAPSHOT_PATH = os.path.join(_BASE_DIR, "web", "data", "btc_lth_daily.json")

_HEADERS = {
    "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
    "Accept": "application/json",
}

_URLS = {
    "lth": "https://api.bitcoin-data.com/v1/long-term-hodler-supply-btc",
    "supply": "https://api.bitcoin-data.com/v1/supply-current",
    "issued": "https://api.bitcoin-data.com/v1/btc-issued",
}


def _http_get_json(url: str, timeout: float = 8.0):
    req = urllib.request.Request(url, headers=_HEADERS)
    with urllib.request.urlopen(req, timeout=timeout, context=_get_ssl_context()) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _fetch_live_bgeometrics() -> list:
    raw = {}
    with ThreadPoolExecutor(max_workers=3) as pool:
        futs = {pool.submit(_http_get_json, url, 8.0): k for k, url in _URLS.items()}
        for fut, k in futs.items():
            data = fut.result()
            if not isinstance(data, list) or not data:
                raise ValueError(f"Invalid BGeometrics payload for {k}")
            raw[k] = data

    by_date = {}
    for row in raw["lth"]:
        d = row.get("d")
        val = row.get("longTermHodlerSupplyBtc")
        ts = row.get("unixTs")
        if d and val is not None and ts is not None:
            by_date[d] = {"time": int(ts), "date": str(d), "lthSupply": float(val)}

    for row in raw["supply"]:
        d = row.get("d")
        val = row.get("supplyCurrent")
        if d and d in by_date and val is not None:
            by_date[d]["supplyCurrent"] = float(val)

    for row in raw["issued"]:
        d = row.get("d")
        val = row.get("btcIssued")
        if d and d in by_date and val is not None:
            by_date[d]["btcIssued"] = float(val)

    points = [
        pt for pt in by_date.values()
        if pt.get("lthSupply", 0) > 0
        and pt.get("supplyCurrent", 0) > 0
        and pt.get("btcIssued") is not None
    ]
    points.sort(key=lambda x: x["time"])
    if not points:
        raise ValueError("Empty merged BGeometrics LTH dataset")
    return points


def _load_snapshot_payload():
    if not os.path.exists(_SNAPSHOT_PATH):
        return None
    try:
        with open(_SNAPSHOT_PATH, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        pts = data.get("points") if isinstance(data, dict) else None
        if isinstance(pts, list) and pts:
            return {
                "ok": True,
                "symbol": "BTC",
                "source": "BGEOMETRICS_SNAPSHOT",
                "stale": True,
                "updatedAt": int(data.get("updatedAt") or int(time.time())),
                "count": len(pts),
                "points": pts,
            }
    except Exception:
        pass
    return None


def compute_btc_lth_inflation_metrics(points: list, smooth_days: int = 365, nominal_sma_days: int = 7) -> dict:
    """Compute Nominal Inflation, inverted LTH Accumulation Rate, and LTH Market Inflation Rate (%)."""
    if not points:
        return {"points": [], "summary": None}

    smooth_w = max(7, min(730, int(smooth_days or 365)))
    nom_w = max(1, min(90, int(nominal_sma_days or 7)))
    target_sec = smooth_w * 86400
    min_dt_days = smooth_w * 0.8

    out_points = []
    issued_buf = []
    issued_sum = 0.0
    k_ptr = 0

    for j, pt in enumerate(points):
        t = int(pt["time"])
        lth = float(pt["lthSupply"])
        sup = float(pt["supplyCurrent"])
        issued = float(pt["btcIssued"])

        issued_buf.append(issued)
        issued_sum += issued
        if len(issued_buf) > nom_w:
            issued_sum -= issued_buf.pop(0)
        issued_avg = issued_sum / len(issued_buf)

        nominal_pct = (issued_avg * 365.0 / sup) * 100.0 if sup > 0 else None

        target_t = t - target_sec
        while k_ptr + 1 < j and points[k_ptr + 1]["time"] <= target_t:
            k_ptr += 1

        lth_accum_pct = None
        market_inf_pct = None
        if j > 0 and points[k_ptr]["time"] <= target_t + 2 * 86400:
            dt_days = (t - points[k_ptr]["time"]) / 86400.0
            if dt_days >= min_dt_days and sup > 0:
                ann_delta_lth = ((lth - float(points[k_ptr]["lthSupply"])) / dt_days) * 365.0
                lth_accum_pct = -(ann_delta_lth / sup) * 100.0
                if nominal_pct is not None:
                    market_inf_pct = nominal_pct + lth_accum_pct

        out_points.append({
            "time": t,
            "date": pt.get("date", ""),
            "lthSupply": round(lth, 2),
            "supplyCurrent": round(sup, 2),
            "btcIssued": round(issued, 2),
            "nominalInflationPct": round(nominal_pct, 4) if nominal_pct is not None else None,
            "lthAccumRatePct": round(lth_accum_pct, 4) if lth_accum_pct is not None else None,
            "lthMarketInflationPct": round(market_inf_pct, 4) if market_inf_pct is not None else None,
        })

    latest_valid = next((p for p in reversed(out_points) if p["lthMarketInflationPct"] is not None), out_points[-1])
    summary = {
        "date": latest_valid["date"],
        "lthSupply": latest_valid["lthSupply"],
        "supplyCurrent": latest_valid["supplyCurrent"],
        "nominalInflationPct": latest_valid["nominalInflationPct"],
        "lthAccumRatePct": latest_valid["lthAccumRatePct"],
        "lthMarketInflationPct": latest_valid["lthMarketInflationPct"],
        "regime": (
            "NET_DEFLATION_ACCUMULATION"
            if (latest_valid["lthMarketInflationPct"] or 0.0) < 0.0
            else (
                "LTH_DISTRIBUTION"
                if (latest_valid["lthMarketInflationPct"] or 0.0) > (latest_valid["nominalInflationPct"] or 0.0)
                else "NEUTRAL_ABSORPTION"
            )
        ),
    }
    return {"points": out_points, "summary": summary}


def _build_onchain_response(raw_pts: list, source: str, stale: bool, updated_at: int, smooth_days: int, nominal_sma_days: int = 7, warning: str = None) -> dict:
    smooth_w = max(7, min(730, int(smooth_days or 365)))
    nom_w = max(1, min(90, int(nominal_sma_days or 7)))
    computed = compute_btc_lth_inflation_metrics(raw_pts, smooth_days=smooth_w, nominal_sma_days=nom_w)
    payload = {
        "ok": True,
        "symbol": "BTC",
        "source": source,
        "stale": stale,
        "updatedAt": int(updated_at),
        "smoothDays": smooth_w,
        "nominalSmaDays": nom_w,
        "count": len(computed["points"]),
        "summary": computed["summary"],
        "points": computed["points"],
    }
    if warning:
        payload["warning"] = warning
    return payload


def _get_onchain_payload(force_refresh: bool = False, smooth_days: int = 365, nominal_sma_days: int = 7):
    global _CACHE_DATA, _CACHE_TS, _LAST_REFRESH_TS
    now = time.time()
    smooth_w = max(7, min(730, int(smooth_days or 365)))
    nom_w = max(1, min(90, int(nominal_sma_days or 7)))
    with _CACHE_LOCK:
        can_refresh = force_refresh and (now - _LAST_REFRESH_TS) >= REFRESH_COOLDOWN
        if not can_refresh and _CACHE_DATA is not None and (now - _CACHE_TS) < CACHE_TTL:
            raw_pts = _CACHE_DATA.get("points") or []
            if raw_pts:
                payload = _build_onchain_response(
                    raw_pts,
                    _CACHE_DATA.get("source", "BGEOMETRICS"),
                    bool(_CACHE_DATA.get("stale", False)),
                    _CACHE_DATA.get("updatedAt", int(now)),
                    smooth_w,
                    nominal_sma_days=nom_w,
                )
                return payload, 200, "public, max-age=3600, s-maxage=43200, stale-while-revalidate=86400"
        if can_refresh:
            _LAST_REFRESH_TS = now

    try:
        pts = _fetch_live_bgeometrics()
        now_int = int(time.time())
        with _CACHE_LOCK:
            _CACHE_DATA = {"points": pts, "source": "BGEOMETRICS", "stale": False, "updatedAt": now_int}
            _CACHE_TS = time.time()
        payload = _build_onchain_response(pts, "BGEOMETRICS", False, now_int, smooth_w, nominal_sma_days=nom_w)
        return payload, 200, "public, max-age=3600, s-maxage=43200, stale-while-revalidate=86400"
    except Exception as exc:
        with _CACHE_LOCK:
            if _CACHE_DATA is not None and _CACHE_DATA.get("points"):
                payload = _build_onchain_response(
                    _CACHE_DATA["points"],
                    "BGEOMETRICS_STALE_CACHE",
                    True,
                    _CACHE_DATA.get("updatedAt", int(time.time())),
                    smooth_w,
                    nominal_sma_days=nom_w,
                    warning=str(exc),
                )
                return payload, 200, "public, max-age=300, s-maxage=600"

        snap = _load_snapshot_payload()
        if snap is not None and snap.get("points"):
            payload = _build_onchain_response(
                snap["points"],
                "BGEOMETRICS_SNAPSHOT",
                True,
                snap.get("updatedAt", int(time.time())),
                smooth_w,
                nominal_sma_days=nom_w,
                warning=str(exc),
            )
            return payload, 200, "public, max-age=300, s-maxage=600"

        return {
            "ok": False,
            "symbol": "BTC",
            "source": "UNAVAILABLE",
            "smoothDays": smooth_w,
            "count": 0,
            "summary": None,
            "points": [],
            "error": str(exc),
        }, 502, "no-store"


def app(environ, start_response):
    method = environ.get("REQUEST_METHOD", "GET").upper()
    cors_headers = build_cors_headers(environ, "GET, HEAD, OPTIONS")

    if method == "OPTIONS":
        return wsgi_options_response(start_response, cors_headers)

    if method not in ("GET", "HEAD"):
        return wsgi_method_not_allowed(start_response, "GET, HEAD, OPTIONS", cors_headers)

    qs = urllib.parse.parse_qs(environ.get("QUERY_STRING", ""))
    refresh = qs.get("refresh", ["0"])[0].lower() in ("1", "true", "yes")
    try:
        smooth_days = int(qs.get("smoothDays", ["365"])[0])
    except (TypeError, ValueError):
        return wsgi_json_response(
            start_response,
            400,
            {"ok": False, "error": "Invalid smoothDays parameter"},
            cors_headers=cors_headers,
            extra_headers=[("Cache-Control", "no-store")],
            head_only=(method == "HEAD"),
        )
    try:
        nominal_sma_days = int(qs.get("nominalSmaDays", ["7"])[0])
    except (TypeError, ValueError):
        return wsgi_json_response(
            start_response,
            400,
            {"ok": False, "error": "Invalid nominalSmaDays parameter"},
            cors_headers=cors_headers,
            extra_headers=[("Cache-Control", "no-store")],
            head_only=(method == "HEAD"),
        )
    payload, status, cache_ctrl = _get_onchain_payload(force_refresh=refresh, smooth_days=smooth_days, nominal_sma_days=nominal_sma_days)

    return wsgi_json_response(
        start_response,
        status,
        payload,
        cors_headers=cors_headers,
        extra_headers=[("Cache-Control", cache_ctrl)],
        head_only=(method == "HEAD"),
    )
