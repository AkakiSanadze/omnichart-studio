"""
Vercel Serverless Function: Web Push VAPID Public Key Provider
GET only; stdlib only.
"""

import json
import os
from http.server import BaseHTTPRequestHandler


def _get_vapid_data():
    key = os.environ.get("VAPID_PUBLIC_KEY")
    if not key or not key.strip():
        return {"error": "VAPID not configured"}, 500
    return {"publicKey": key.strip()}, 200


class handler(BaseHTTPRequestHandler):
    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.end_headers()

    def do_GET(self):
        data, status = _get_vapid_data()
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        body = json.dumps({"error": "Method Not Allowed"}).encode("utf-8")
        self.send_response(405)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format, *args):
        pass


def app(environ, start_response):
    method = environ.get("REQUEST_METHOD", "GET")
    cors_headers = [
        ("Content-Type", "application/json; charset=utf-8"),
        ("Access-Control-Allow-Origin", "*"),
        ("Access-Control-Allow-Methods", "GET, OPTIONS"),
        ("Access-Control-Allow-Headers", "Content-Type, Authorization"),
        ("Cache-Control", "no-store"),
    ]
    if method == "OPTIONS":
        start_response("200 OK", cors_headers)
        return [b""]

    if method != "GET":
        body = json.dumps({"error": "Method Not Allowed"}).encode("utf-8")
        cors_headers.append(("Content-Length", str(len(body))))
        start_response("405 Method Not Allowed", cors_headers)
        return [body]

    data, status = _get_vapid_data()
    body = json.dumps(data, ensure_ascii=False).encode("utf-8")
    status_str = "200 OK" if status == 200 else "500 Internal Server Error"
    cors_headers.append(("Content-Length", str(len(body))))
    start_response(status_str, cors_headers)
    return [body]
