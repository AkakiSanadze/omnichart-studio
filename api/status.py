"""
Vercel Serverless Function: API Status
Returns the server status and deployment environment.
Zero external dependencies (Python stdlib only).
"""

import json
import time
from http.server import BaseHTTPRequestHandler


def _get_status_payload():
    return {
        "status": "online",
        "name": "OmniChart Cloud (Vercel)",
        "mode": "cloud_serverless",
        "platform": "vercel",
        "timestamp": int(time.time()),
        "yahoo_proxy": "/api/yahoo"
    }


class handler(BaseHTTPRequestHandler):
    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.end_headers()

    def do_GET(self):
        body = json.dumps(_get_status_payload(), ensure_ascii=False).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format, *args):
        pass


def app(environ, start_response):
    method = environ.get("REQUEST_METHOD", "GET")
    headers = [
        ("Content-Type", "application/json; charset=utf-8"),
        ("Access-Control-Allow-Origin", "*"),
        ("Access-Control-Allow-Methods", "GET, OPTIONS"),
        ("Access-Control-Allow-Headers", "Content-Type, Authorization")
    ]
    if method == "OPTIONS":
        start_response("200 OK", headers)
        return [b""]

    body = json.dumps(_get_status_payload(), ensure_ascii=False).encode("utf-8")
    headers.append(("Content-Length", str(len(body))))
    start_response("200 OK", headers)
    return [body]
