"""
Vercel Serverless Function: Economic Calendar Proxy
Proxies https://nfs.faireconomy.media/ff_calendar_thisweek.json
Zero external dependencies (Python stdlib urllib only).
"""

import json
import threading
import time
import urllib.request

from api._common import (
    _get_ssl_context,
    build_cors_headers,
    wsgi_json_response,
    wsgi_method_not_allowed,
    wsgi_options_response,
)

UPSTREAM_URL = "https://nfs.faireconomy.media/ff_calendar_thisweek.json"
CACHE_TTL = 600  # 10 minutes

_CACHE_LOCK = threading.Lock()
_CACHE_BODY = None
_CACHE_TIME = 0.0

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    "Accept": "application/json, text/plain, */*",
}


def _fetch_calendar(return_stale: bool = False):
    global _CACHE_BODY, _CACHE_TIME
    now = time.time()
    with _CACHE_LOCK:
        if _CACHE_BODY is not None and (now - _CACHE_TIME) < CACHE_TTL:
            return (_CACHE_BODY, 200, False) if return_stale else (_CACHE_BODY, 200)

    try:
        req = urllib.request.Request(UPSTREAM_URL, headers=HEADERS)
        with urllib.request.urlopen(req, timeout=10, context=_get_ssl_context()) as resp:
            if resp.status == 200:
                body = resp.read()
                parsed = json.loads(body.decode("utf-8"))
                if not isinstance(parsed, list):
                    raise ValueError("Calendar payload is not a JSON array")
                with _CACHE_LOCK:
                    _CACHE_BODY = body
                    _CACHE_TIME = time.time()
                return (body, 200, False) if return_stale else (body, 200)
    except Exception:
        pass

    with _CACHE_LOCK:
        if _CACHE_BODY is not None:
            return (_CACHE_BODY, 200, True) if return_stale else (_CACHE_BODY, 200)
    err = json.dumps({"error": "calendar upstream failed"}).encode("utf-8")
    return (err, 502, False) if return_stale else (err, 502)


def app(environ, start_response):
    method = environ.get("REQUEST_METHOD", "GET").upper()
    cors_headers = build_cors_headers(environ, "GET, HEAD, OPTIONS")

    if method == "OPTIONS":
        return wsgi_options_response(start_response, cors_headers)

    if method not in ("GET", "HEAD"):
        return wsgi_method_not_allowed(start_response, "GET, HEAD, OPTIONS", cors_headers)

    body, status, is_stale = _fetch_calendar(return_stale=True)
    if status != 200:
        cache_ctrl = "no-store"
    elif is_stale:
        cache_ctrl = "public, max-age=60"
    else:
        cache_ctrl = "public, max-age=600"

    return wsgi_json_response(
        start_response,
        status,
        body,
        cors_headers=cors_headers,
        extra_headers=[("Cache-Control", cache_ctrl)],
        head_only=(method == "HEAD"),
    )
