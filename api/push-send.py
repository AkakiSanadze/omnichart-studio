"""
Vercel Serverless Function: Web Push Dispatcher
POST only; requires pywebpush (listed in requirements.txt).
"""

from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import logging
import os
import threading
import time
import urllib.request

from api._common import (
    PayloadTooLargeError,
    _get_ssl_context,
    build_cors_headers,
    is_allowed_push_endpoint,
    is_valid_github_token,
    read_wsgi_body,
    wsgi_json_response,
    wsgi_method_not_allowed,
    wsgi_options_response,
)

try:
    import pywebpush
except ImportError:
    pywebpush = None

logger = logging.getLogger(__name__)
_TOKEN_CACHE_LOCK = threading.Lock()
_TOKEN_CACHE = {}
_TOKEN_CACHE_TTL = 300.0


def _get_allowed_github_users() -> set:
    allowed_raw = os.environ.get("PUSH_ALLOWED_GITHUB_USERS", "").strip()
    if not allowed_raw:
        return set()
    return {u.strip().lower() for u in allowed_raw.split(",") if u.strip()}


def _validate_github_token(token: str, allowed_users: set = None) -> bool:
    if not is_valid_github_token(token):
        return False
    users = allowed_users if allowed_users is not None else _get_allowed_github_users()
    if not users:
        return False
    tok_clean = token.strip()
    cache_key = (hashlib.sha256(tok_clean.encode("ascii")).hexdigest(), frozenset(users))
    now = time.time()
    with _TOKEN_CACHE_LOCK:
        cached = _TOKEN_CACHE.get(cache_key)
        if cached and (now - cached[1]) < _TOKEN_CACHE_TTL:
            return cached[0]

    gh_headers = {
        "Authorization": f"token {tok_clean}",
        "User-Agent": "OmniChart-Studio",
        "Accept": "application/vnd.github+json",
    }
    gh_req = urllib.request.Request("https://api.github.com/user", headers=gh_headers, method="GET")
    valid = False
    try:
        with urllib.request.urlopen(gh_req, timeout=5, context=_get_ssl_context()) as gh_resp:
            if gh_resp.status == 200:
                user_data = json.loads(gh_resp.read().decode("utf-8"))
                login = str(user_data.get("login") or "").strip().lower()
                valid = bool(login and login in users)
    except Exception:
        valid = False

    with _TOKEN_CACHE_LOCK:
        if len(_TOKEN_CACHE) >= 128:
            for k in list(_TOKEN_CACHE.keys())[:32]:
                _TOKEN_CACHE.pop(k, None)
        _TOKEN_CACHE[cache_key] = (valid, time.time())
    return valid


def _sanitize_push_url(raw_url) -> str:
    if not isinstance(raw_url, str):
        return "/"
    u = raw_url.strip()
    if u.startswith("/") and not u.startswith("//") and len(u) <= 512:
        return u
    return "/"


def _handle_push_send_data(req_data: dict):
    if pywebpush is None:
        return {"ok": False, "error": "pywebpush missing"}, 501

    if not isinstance(req_data, dict):
        return {"ok": False, "error": "Body must be a JSON object"}, 400

    allowed_users = _get_allowed_github_users()
    if not allowed_users:
        return {"ok": False, "error": "Push relay disabled: PUSH_ALLOWED_GITHUB_USERS is not configured"}, 403

    token = req_data.get("token")
    if not token or not isinstance(token, str) or not token.strip():
        return {"ok": False, "error": "არასწორი ტოკენი"}, 401

    if not _validate_github_token(token, allowed_users=allowed_users):
        return {"ok": False, "error": "არასწორი ტოკენი"}, 401

    vapid_private_key = os.environ.get("VAPID_PRIVATE_KEY", "").strip().replace("\\n", "\n")
    if not vapid_private_key:
        return {"ok": False, "error": "VAPID not configured"}, 500

    vapid_contact = os.environ.get("VAPID_CONTACT", "mailto:omnichart-push@users.noreply.github.com").strip() or "mailto:omnichart-push@users.noreply.github.com"

    subscriptions = req_data.get("subscriptions")
    if not isinstance(subscriptions, list):
        subscriptions = []
    subscriptions = subscriptions[:50]

    title = str(req_data.get("title") or "OmniChart Studio")[:160]
    body_text = str(req_data.get("body") or "")[:500]
    url = _sanitize_push_url(req_data.get("url"))

    payload_str = json.dumps({"title": title, "body": body_text, "url": url}, ensure_ascii=False)

    valid_targets = []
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
                sub_info = None

        if isinstance(sub_info, dict) and endpoint and is_allowed_push_endpoint(str(endpoint)):
            valid_targets.append((str(endpoint).strip(), sub_info))

    def _send_one(item):
        ep, s_info = item
        try:
            pywebpush.webpush(
                subscription_info=s_info,
                data=payload_str,
                vapid_private_key=vapid_private_key,
                vapid_claims={"sub": vapid_contact},
                timeout=2.5,
            )
            return ("sent", ep, None)
        except Exception as ex:
            status_code = getattr(getattr(ex, "response", None), "status_code", None)
            if status_code in (404, 410):
                return ("expired", ep, None)
            err_str = str(ex)
            logger.warning("Push delivery failed for endpoint %s: %s", ep[:64], err_str)
            if status_code is None and any(k in err_str.lower() for k in ("vapid", "pem", "der", "ecdsa", "key")):
                return ("config_error", ep, err_str)
            return ("failed", ep, err_str)

    sent = 0
    failed = 0
    config_errors = 0
    expired = []

    if valid_targets:
        workers = min(8, len(valid_targets))
        with ThreadPoolExecutor(max_workers=workers) as executor:
            for outcome, ep, _err in executor.map(_send_one, valid_targets):
                if outcome == "sent":
                    sent += 1
                elif outcome == "expired":
                    if ep not in expired:
                        expired.append(ep)
                elif outcome == "config_error":
                    config_errors += 1
                    failed += 1
                else:
                    failed += 1

    if config_errors > 0 and sent == 0 and config_errors == len(valid_targets):
        return {"ok": False, "error": "Invalid VAPID configuration"}, 500

    return {"ok": True, "sent": sent, "failed": failed, "expired": expired}, 200


def _handle_push_send(body_bytes: bytes):
    try:
        req_data = json.loads(body_bytes.decode("utf-8"))
    except Exception:
        return {"ok": False, "error": "Invalid JSON body"}, 400
    return _handle_push_send_data(req_data)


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

    res_data, status_code = _handle_push_send(body)
    return wsgi_json_response(
        start_response,
        status_code,
        res_data,
        cors_headers=cors_headers,
        extra_headers=[("Cache-Control", "no-store")],
    )
