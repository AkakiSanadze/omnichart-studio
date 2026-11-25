"""
Vercel Serverless Function: Cloud Sync via GitHub Gist
Zero external dependencies (Python stdlib urllib/json only).
"""

import json
import re
import urllib.error
import urllib.parse
import urllib.request

from api._common import (
    MAX_GIST_RAW_BYTES,
    PayloadTooLargeError,
    _get_ssl_context,
    build_cors_headers,
    is_valid_github_token,
    read_wsgi_body,
    wsgi_json_response,
    wsgi_method_not_allowed,
    wsgi_options_response,
)


def _handle_sync_data(req_data: dict):
    if not isinstance(req_data, dict):
        return {"ok": False, "error": "Body must be a JSON object"}, 400

    action = req_data.get("action")
    token = req_data.get("token")
    if not is_valid_github_token(token):
        return {"ok": False, "error": "არასწორი ტოკენი"}, 401

    token = token.strip()
    raw_gist_id = req_data.get("gistId")
    if raw_gist_id is not None and not isinstance(raw_gist_id, str):
        return {"ok": False, "error": "Invalid Gist ID format"}, 400
    gist_id = (raw_gist_id or "").strip()
    if gist_id and not re.match(r"^[a-fA-F0-9]{1,64}$", gist_id):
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
            },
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
                method=gh_method,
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
                method="GET",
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
                    raw_url = str(file_info["raw_url"])
                    parsed_raw = urllib.parse.urlparse(raw_url)
                    try:
                        raw_port = parsed_raw.port
                    except ValueError:
                        raw_port = -1
                    if (
                        parsed_raw.scheme != "https"
                        or parsed_raw.hostname != "gist.githubusercontent.com"
                        or raw_port not in (None, 443)
                        or parsed_raw.username is not None
                        or parsed_raw.password is not None
                    ):
                        return {"ok": False, "error": "Untrusted gist raw_url host"}, 502
                    raw_req = urllib.request.Request(
                        raw_url,
                        headers={
                            "Authorization": f"token {token}",
                            "User-Agent": "OmniChart-Studio",
                        },
                    )
                    with urllib.request.urlopen(raw_req, timeout=20, context=_get_ssl_context()) as raw_resp:
                        raw_bytes = raw_resp.read(MAX_GIST_RAW_BYTES + 1)
                        if len(raw_bytes) > MAX_GIST_RAW_BYTES:
                            return {"ok": False, "error": "Synced gist exceeds size limit"}, 413
                        content = raw_bytes.decode("utf-8")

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
                    "updatedAt": data.get("updated_at") or "",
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


def _handle_sync_request(body_bytes: bytes):
    try:
        req_data = json.loads(body_bytes.decode("utf-8"))
    except Exception:
        return {"ok": False, "error": "Invalid JSON body"}, 400
    return _handle_sync_data(req_data)


def app(environ, start_response):
    method = environ.get("REQUEST_METHOD", "GET").upper()
    cors_headers = build_cors_headers(environ, "POST, OPTIONS", restricted=True)

    if method == "OPTIONS":
        return wsgi_options_response(start_response, cors_headers)

    if method != "POST":
        return wsgi_method_not_allowed(start_response, "POST, OPTIONS", cors_headers)

    try:
        body = read_wsgi_body(environ)
    except PayloadTooLargeError:
        return wsgi_json_response(
            start_response,
            413,
            {"ok": False, "error": "Payload too large"},
            cors_headers=cors_headers,
            extra_headers=[("Cache-Control", "no-store")],
        )
    except ValueError as e:
        return wsgi_json_response(
            start_response,
            400,
            {"ok": False, "error": str(e)},
            cors_headers=cors_headers,
            extra_headers=[("Cache-Control", "no-store")],
        )

    res_data, status_code = _handle_sync_request(body)
    return wsgi_json_response(
        start_response,
        status_code,
        res_data,
        cors_headers=cors_headers,
        extra_headers=[("Cache-Control", "no-store")],
    )
