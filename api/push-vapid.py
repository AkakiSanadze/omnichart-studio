"""
Vercel Serverless Function: Web Push VAPID Public Key Provider
GET only; stdlib only.
"""

import os

from api._common import (
    build_cors_headers,
    wsgi_json_response,
    wsgi_method_not_allowed,
    wsgi_options_response,
)


def _get_vapid_data():
    key = os.environ.get("VAPID_PUBLIC_KEY")
    if not key or not key.strip():
        return {"error": "VAPID not configured"}, 500
    return {"publicKey": key.strip()}, 200


def app(environ, start_response):
    method = environ.get("REQUEST_METHOD", "GET").upper()
    cors_headers = build_cors_headers(environ, "GET, HEAD, OPTIONS")

    if method == "OPTIONS":
        return wsgi_options_response(start_response, cors_headers)

    if method not in ("GET", "HEAD"):
        return wsgi_method_not_allowed(start_response, "GET, HEAD, OPTIONS", cors_headers)

    data, status = _get_vapid_data()
    return wsgi_json_response(
        start_response,
        status,
        data,
        cors_headers=cors_headers,
        extra_headers=[("Cache-Control", "no-store")],
        head_only=(method == "HEAD"),
    )
