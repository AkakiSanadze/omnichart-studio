"""
Vercel Serverless Function: Economic Calendar Proxy
Proxies https://nfs.faireconomy.media/ff_calendar_thisweek.json
Zero external dependencies (Python stdlib urllib only).
"""

import json
import ssl
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler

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

UPSTREAM_URL = "https://nfs.faireconomy.media/ff_calendar_thisweek.json"
CACHE_TTL = 600  # 10 minutes

_CACHE_LOCK = threading.Lock()
_CACHE_BODY = None
_CACHE_TIME = 0

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    "Accept": "application/json, text/plain, */*"
}


def _fetch_calendar():
    global _CACHE_BODY, _CACHE_TIME
    now = time.time()
    with _CACHE_LOCK:
        if _CACHE_BODY is not None and (now - _CACHE_TIME) < CACHE_TTL:
            return _CACHE_BODY, 200

    try:
        req = urllib.request.Request(UPSTREAM_URL, headers=HEADERS)
        with urllib.request.urlopen(req, timeout=10, context=_get_ssl_context()) as resp:
            if resp.status == 200:
                body = resp.read()
                # Verify valid JSON
                json.loads(body.decode("utf-8"))
                with _CACHE_LOCK:
                    _CACHE_BODY = body
                    _CACHE_TIME = now
                return body, 200
    except Exception:
        pass

    with _CACHE_LOCK:
        if _CACHE_BODY is not None:
            return _CACHE_BODY, 200
    return json.dumps({"error": "calendar upstream failed"}).encode("utf-8"), 502


class handler(BaseHTTPRequestHandler):
    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.end_headers()

    def do_GET(self):
        body, status = _fetch_calendar()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("Cache-Control", "public, max-age=600" if status == 200 else "no-store")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format, *args):
        pass


def app(environ, start_response):
    method = environ.get("REQUEST_METHOD", "GET")
    if method == "OPTIONS":
        headers = [
            ("Content-Type", "application/json; charset=utf-8"),
            ("Access-Control-Allow-Origin", "*"),
            ("Access-Control-Allow-Methods", "GET, OPTIONS"),
            ("Access-Control-Allow-Headers", "Content-Type, Authorization"),
            ("Cache-Control", "public, max-age=600")
        ]
        start_response("200 OK", headers)
        return [b""]

    body, status = _fetch_calendar()
    cache_ctrl = "public, max-age=600" if status == 200 else "no-store"
    headers = [
        ("Content-Type", "application/json; charset=utf-8"),
        ("Access-Control-Allow-Origin", "*"),
        ("Access-Control-Allow-Methods", "GET, OPTIONS"),
        ("Access-Control-Allow-Headers", "Content-Type, Authorization"),
        ("Cache-Control", cache_ctrl),
        ("Content-Length", str(len(body)))
    ]
    if status == 200:
        start_response("200 OK", headers)
    else:
        start_response("502 Bad Gateway", headers)
    return [body]
