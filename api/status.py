"""
Vercel Serverless Function: API Status
Returns the server status and deployment environment.
Zero external dependencies (Python stdlib only).
"""

import time

from api._common import (
    build_cors_headers,
    wsgi_json_response,
    wsgi_method_not_allowed,
    wsgi_options_response,
)


def _get_status_payload():
    return {
        "status": "online",
        "name": "OmniChart Cloud (Vercel)",
        "mode": "cloud_serverless",
        "platform": "vercel",
        "timestamp": int(time.time()),
        "yahoo_proxy": "/api/yahoo",
    }


def app(environ, start_response):
    method = environ.get("REQUEST_METHOD", "GET").upper()
    cors_headers = build_cors_headers(environ, "GET, HEAD, OPTIONS")

    if method == "OPTIONS":
        return wsgi_options_response(start_response, cors_headers)

    if method not in ("GET", "HEAD"):
        return wsgi_method_not_allowed(start_response, "GET, HEAD, OPTIONS", cors_headers)

    return wsgi_json_response(
        start_response,
        200,
        _get_status_payload() if method == "GET" else b"",
        cors_headers=cors_headers,
        extra_headers=[("Cache-Control", "no-store")],
    )
