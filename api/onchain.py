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
_CACHE_LOCK = threading.Lock()
_CACHE_DATA = None
_CACHE_TS = 0.0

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


def _get_onchain_payload(force_refresh: bool = False):
    global _CACHE_DATA, _CACHE_TS
    now = time.time()
    with _CACHE_LOCK:
        if not force_refresh and _CACHE_DATA is not None and (now - _CACHE_TS) < CACHE_TTL:
            return _CACHE_DATA, 200, "public, max-age=3600, s-maxage=43200, stale-while-revalidate=86400"

    try:
        pts = _fetch_live_bgeometrics()
        payload = {
            "ok": True,
            "symbol": "BTC",
            "source": "BGEOMETRICS",
            "stale": False,
            "updatedAt": int(time.time()),
            "count": len(pts),
            "points": pts,
        }
        with _CACHE_LOCK:
            _CACHE_DATA = payload
            _CACHE_TS = time.time()
        return payload, 200, "public, max-age=3600, s-maxage=43200, stale-while-revalidate=86400"
    except Exception as exc:
        with _CACHE_LOCK:
            if _CACHE_DATA is not None:
                stale_payload = dict(_CACHE_DATA)
                stale_payload["stale"] = True
                stale_payload["source"] = "BGEOMETRICS_STALE_CACHE"
                stale_payload["warning"] = str(exc)
                return stale_payload, 200, "public, max-age=300, s-maxage=600"

        snap = _load_snapshot_payload()
        if snap is not None:
            snap["warning"] = str(exc)
            return snap, 200, "public, max-age=300, s-maxage=600"

        return {"ok": False, "symbol": "BTC", "source": "UNAVAILABLE", "points": [], "error": str(exc)}, 502, "no-store"


def app(environ, start_response):
    method = environ.get("REQUEST_METHOD", "GET").upper()
    cors_headers = build_cors_headers(environ, "GET, HEAD, OPTIONS")

    if method == "OPTIONS":
        return wsgi_options_response(start_response, cors_headers)

    if method not in ("GET", "HEAD"):
        return wsgi_method_not_allowed(start_response, "GET, HEAD, OPTIONS", cors_headers)

    qs = urllib.parse.parse_qs(environ.get("QUERY_STRING", ""))
    refresh = qs.get("refresh", ["0"])[0].lower() in ("1", "true", "yes")
    payload, status, cache_ctrl = _get_onchain_payload(force_refresh=refresh)

    return wsgi_json_response(
        start_response,
        status,
        payload,
        cors_headers=cors_headers,
        extra_headers=[("Cache-Control", cache_ctrl)],
    )
