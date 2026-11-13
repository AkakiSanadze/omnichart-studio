"""
Vercel Serverless Function: Web Push Notification Dispatcher
Validates GitHub PAT auth and dispatches web push messages to target subscriptions.
"""

import json
import os
import ssl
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

try:
    import pywebpush
    from pywebpush import WebPushException
except ImportError:
    pywebpush = None
    WebPushException = Exception


def _validate_github_token(token: str) -> bool:
    if not token or not isinstance(token, str) or not token.strip():
        return False
    gh_headers = {
        "Authorization": f"token {token.strip()}",
        "User-Agent": "OmniChart-Studio",
        "Accept": "application/vnd.github+json",
    }
    gh_req = urllib.request.Request("https://api.github.com/user", headers=gh_headers, method="GET")
    try:
        with urllib.request.urlopen(gh_req, timeout=15, context=_get_ssl_context()) as gh_resp:
            return gh_resp.status == 200
    except Exception:
        return False


def _handle_push_send(body_bytes: bytes):
    if pywebpush is None:
        return {"ok": False, "error": "pywebpush missing"}, 500

    try:
        req_data = json.loads(body_bytes.decode("utf-8"))
    except Exception:
        return {"ok": False, "error": "Invalid JSON body"}, 400

    if not isinstance(req_data, dict):
        return {"ok": False, "error": "Body must be a JSON object"}, 400

    token = req_data.get("token")
    if not token or not isinstance(token, str) or not token.strip():
        return {"ok": False, "error": "არასწორი ტოკენი"}, 401

    if not _validate_github_token(token):
        return {"ok": False, "error": "არასწორი ტოკენი"}, 401

    vapid_private_key = os.environ.get("VAPID_PRIVATE_KEY", "").strip()
    if not vapid_private_key:
        return {"ok": False, "error": "VAPID not configured"}, 500

    vapid_contact = os.environ.get("VAPID_CONTACT", "mailto:admin@example.com").strip() or "mailto:admin@example.com"
    vapid_claims = {"sub": vapid_contact}

    subscriptions = req_data.get("subscriptions")
    if not isinstance(subscriptions, list):
        subscriptions = []
    subscriptions = subscriptions[:100]

    title = req_data.get("title") or "OmniChart Studio"
    body_text = req_data.get("body") or ""
    url = req_data.get("url") or "/"

    payload_str = json.dumps({"title": title, "body": body_text, "url": url}, ensure_ascii=False)

    sent = 0
    expired = []

    for sub in subscriptions:
        endpoint = None
        sub_info = sub
        if isinstance(sub, dict):
            endpoint = sub.get("endpoint")
        elif isinstance(sub, str):
            try:
                parsed = json.loads(sub)
                if isinstance(parsed, dict):
                    sub_info = parsed
                    endpoint = parsed.get("endpoint")
            except Exception:
                pass

        if not sub_info or not endpoint or not str(endpoint).startswith("https://"):
            continue

        try:
            pywebpush.webpush(
                subscription_info=sub_info,
                data=payload_str,
                vapid_private_key=vapid_private_key,
                vapid_claims=vapid_claims,
            )
            sent += 1
        except WebPushException as ex:
            status_code = getattr(getattr(ex, "response", None), "status_code", None)
            if status_code in (404, 410) or "410" in str(ex) or "404" in str(ex):
                if endpoint and endpoint not in expired:
                    expired.append(endpoint)
        except Exception as ex:
            status_code = getattr(getattr(ex, "response", None), "status_code", None)
            if status_code in (404, 410) or "410" in str(ex) or "404" in str(ex):
                if endpoint and endpoint not in expired:
                    expired.append(endpoint)

    return {"ok": True, "sent": sent, "expired": expired}, 200


class handler(BaseHTTPRequestHandler):
    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.end_headers()

    def do_POST(self):
        try:
            content_length = int(self.headers.get("Content-Length", 0))
        except (ValueError, TypeError):
            content_length = 0
        if content_length > 10 * 1024 * 1024:
            self.send_response(413)
            self.end_headers()
            self.wfile.write(b'{"ok": false, "error": "Payload too large"}')
            return
        body = self.rfile.read(content_length) if content_length > 0 else b""
        res_data, status_code = _handle_push_send(body)
        res_bytes = json.dumps(res_data, ensure_ascii=False).encode("utf-8")

        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(res_bytes)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.end_headers()
        self.wfile.write(res_bytes)

    def do_GET(self):
        res_bytes = json.dumps({"ok": False, "error": "Method Not Allowed"}).encode("utf-8")
        self.send_response(405)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(res_bytes)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(res_bytes)

    def log_message(self, format, *args):
        pass


def app(environ, start_response):
    method = environ.get("REQUEST_METHOD", "GET")
    cors_headers = [
        ("Content-Type", "application/json; charset=utf-8"),
        ("Access-Control-Allow-Origin", "*"),
        ("Access-Control-Allow-Methods", "POST, OPTIONS"),
        ("Access-Control-Allow-Headers", "Content-Type, Authorization"),
    ]
    if method == "OPTIONS":
        start_response("200 OK", cors_headers)
        return [b""]

    if method != "POST":
        res_bytes = json.dumps({"ok": False, "error": "Method Not Allowed"}).encode("utf-8")
        cors_headers.append(("Content-Length", str(len(res_bytes))))
        start_response("405 Method Not Allowed", cors_headers)
        return [res_bytes]

    try:
        content_length = int(environ.get("CONTENT_LENGTH", 0))
    except (ValueError, TypeError):
        content_length = 0

    body = environ.get("wsgi.input").read(content_length) if content_length > 0 else b""
    res_data, status_code = _handle_push_send(body)
    res_bytes = json.dumps(res_data, ensure_ascii=False).encode("utf-8")

    status_str = f"{status_code} OK" if status_code == 200 else f"{status_code} Error"
    if status_code == 400:
        status_str = "400 Bad Request"
    elif status_code == 401:
        status_str = "401 Unauthorized"
    elif status_code == 404:
        status_str = "404 Not Found"
    elif status_code == 500:
        status_str = "500 Internal Server Error"

    cors_headers.append(("Content-Length", str(len(res_bytes))))
    start_response(status_str, cors_headers)
    return [res_bytes]
