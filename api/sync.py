"""
Vercel Serverless Function: Cloud Sync via GitHub Gist
Zero external dependencies (Python stdlib urllib/json only).
"""

import json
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


def _handle_sync_request(body_bytes):
    try:
        req_data = json.loads(body_bytes.decode("utf-8"))
    except Exception:
        return {"ok": False, "error": "Invalid JSON body"}, 400

    if not isinstance(req_data, dict):
        return {"ok": False, "error": "Body must be a JSON object"}, 400

    action = req_data.get("action")
    token = req_data.get("token")
    if not token or not isinstance(token, str) or not token.strip():
        return {"ok": False, "error": "არასწორი ტოკენი"}, 401

    token = token.strip()
    gist_id = (req_data.get("gistId") or "").strip()
    if gist_id:
        import re
        if not re.match(r"^[a-fA-F0-9]{1,64}$", gist_id):
            return {"ok": False, "error": "Invalid Gist ID format"}, 400

    gh_headers = {
        "Authorization": f"token {token}",
        "User-Agent": "OmniChart-Studio",
        "Accept": "application/vnd.github+json",
    }

    if action == "push":
        payload = req_data.get("payload")
        if payload is None:
            return {"ok": False, "error": "Payload is required for push"}, 400

        content_str = json.dumps(payload, ensure_ascii=False)
        gh_body = {
            "description": "OmniChart Studio Sync",
            "files": {
                "omnichart-state.json": {
                    "content": content_str
                }
            }
        }
        if not gist_id:
            gh_body["public"] = False
            gh_url = "https://api.github.com/gists"
            gh_method = "POST"
        else:
            gh_url = f"https://api.github.com/gists/{gist_id}"
            gh_method = "PATCH"

        gh_headers["Content-Type"] = "application/json; charset=utf-8"

        try:
            req = urllib.request.Request(
                gh_url,
                data=json.dumps(gh_body).encode("utf-8"),
                headers=gh_headers,
                method=gh_method
            )
            with urllib.request.urlopen(req, timeout=20, context=_get_ssl_context()) as resp:
                resp_bytes = resp.read()
                data = json.loads(resp_bytes.decode("utf-8"))
                new_gist_id = data.get("id") or gist_id
                updated_at = data.get("updated_at") or ""
                return {"ok": True, "gistId": new_gist_id, "updatedAt": updated_at}, 200
        except urllib.error.HTTPError as e:
            if e.code == 401:
                return {"ok": False, "error": "არასწორი ტოკენი"}, 401
            try:
                err_text = e.read().decode("utf-8")
                err_json = json.loads(err_text)
                err_msg = err_json.get("message") or f"GitHub error: {e.code}"
            except Exception:
                err_msg = f"GitHub error: {e.code}"
            return {"ok": False, "error": err_msg}, e.code
        except urllib.error.URLError as e:
            return {"ok": False, "error": f"Network error: {e.reason}"}, 502
        except Exception as e:
            return {"ok": False, "error": str(e)}, 500

    elif action == "pull":
        if not gist_id:
            return {"ok": False, "error": "Gist ID is required for pull"}, 400

        gh_url = f"https://api.github.com/gists/{gist_id}"
        try:
            req = urllib.request.Request(
                gh_url,
                headers=gh_headers,
                method="GET"
            )
            with urllib.request.urlopen(req, timeout=20, context=_get_ssl_context()) as resp:
                resp_bytes = resp.read()
                data = json.loads(resp_bytes.decode("utf-8"))
                files = data.get("files", {})
                file_info = files.get("omnichart-state.json")
                if not file_info:
                    return {"ok": False, "error": "omnichart-state.json not found in gist"}, 404

                content = file_info.get("content")
                if file_info.get("truncated") and file_info.get("raw_url"):
                    raw_req = urllib.request.Request(
                        file_info["raw_url"],
                        headers={
                            "Authorization": f"token {token}",
                            "User-Agent": "OmniChart-Studio"
                        }
                    )
                    with urllib.request.urlopen(raw_req, timeout=20, context=_get_ssl_context()) as raw_resp:
                        content = raw_resp.read().decode("utf-8")

                if content is None:
                    payload_decoded = {}
                else:
                    try:
                        payload_decoded = json.loads(content)
                    except Exception:
                        payload_decoded = content

                return {
                    "ok": True,
                    "payload": payload_decoded,
                    "updatedAt": data.get("updated_at") or ""
                }, 200
        except urllib.error.HTTPError as e:
            if e.code == 401:
                return {"ok": False, "error": "არასწორი ტოკენი"}, 401
            try:
                err_text = e.read().decode("utf-8")
                err_json = json.loads(err_text)
                err_msg = err_json.get("message") or f"GitHub error: {e.code}"
            except Exception:
                err_msg = f"GitHub error: {e.code}"
            return {"ok": False, "error": err_msg}, e.code
        except urllib.error.URLError as e:
            return {"ok": False, "error": f"Network error: {e.reason}"}, 502
        except Exception as e:
            return {"ok": False, "error": str(e)}, 500

    else:
        return {"ok": False, "error": f"Unsupported action: {action}"}, 400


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
        res_data, status_code = _handle_sync_request(body)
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
        ("Access-Control-Allow-Headers", "Content-Type, Authorization")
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
    res_data, status_code = _handle_sync_request(body)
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
    elif status_code == 502:
        status_str = "502 Bad Gateway"

    cors_headers.append(("Content-Length", str(len(res_bytes))))
    start_response(status_str, cors_headers)
    return [res_bytes]
