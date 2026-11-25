"""
Shared stdlib utilities for Vercel Serverless Functions (api/*.py) and local server.
Prefixed with underscore so Vercel does not expose it as a route.
"""

import ipaddress
import json
import os
import posixpath
import re
import ssl
import urllib.parse
from http import HTTPStatus

MAX_BODY_BYTES = 4 * 1024 * 1024  # 4 MB (within Vercel 4.5 MB limit)
MAX_GIST_RAW_BYTES = 10 * 1024 * 1024  # 10 MB cap for truncated Gist raw_url downloads
_GH_TOKEN_RE = re.compile(r"^[A-Za-z0-9_\-\.]{1,255}$")


def is_valid_github_token(token: str) -> bool:
    """Validate that a GitHub PAT contains only safe ASCII header token characters."""
    if not isinstance(token, str):
        return False
    t = token.strip()
    return bool(t and _GH_TOKEN_RE.match(t))

_CACHED_SSL_CTX = None

_PUSH_EXACT_HOSTS = frozenset({
    "fcm.googleapis.com",
    "android.googleapis.com",
    "updates.push.services.mozilla.com",
    "push.services.mozilla.com",
})

_PUSH_SUFFIX_HOSTS = (
    ".push.services.mozilla.com",
    ".push.apple.com",
    ".notify.windows.com",
    ".push.samsungosp.com",
)


class PayloadTooLargeError(ValueError):
    """Raised when an incoming HTTP body exceeds MAX_BODY_BYTES."""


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


def is_allowed_push_endpoint(url: str) -> bool:
    """Validate that a Web Push subscription endpoint is a safe HTTPS push service URL."""
    if not url or not isinstance(url, str) or len(url) > 2048:
        return False
    try:
        parsed = urllib.parse.urlparse(url.strip())
    except Exception:
        return False

    if parsed.scheme.lower() != "https":
        return False
    if parsed.username or parsed.password:
        return False
    try:
        port = parsed.port
    except ValueError:
        return False
    if port not in (None, 443):
        return False

    host = (parsed.hostname or "").rstrip(".").lower()
    if not host or host in ("localhost", "localhost.localdomain"):
        return False

    # Reject raw IP addresses (v4/v6) to prevent loopback/private/metadata SSRF
    try:
        ipaddress.ip_address(host)
        return False
    except ValueError:
        pass

    if host in _PUSH_EXACT_HOSTS:
        if host.endswith(".googleapis.com"):
            norm_path = posixpath.normpath(parsed.path or "/")
            if ".." in (parsed.path or "") or not (norm_path.startswith("/fcm/") or norm_path.startswith("/wp/")):
                return False
        return True
    if any(host.endswith(suffix) and len(host) > len(suffix) for suffix in _PUSH_SUFFIX_HOSTS):
        return True
    return False


def _status_line(status_code: int) -> str:
    code = int(status_code)
    try:
        phrase = HTTPStatus(code).phrase
    except ValueError:
        phrase = "OK" if 200 <= code < 300 else "Error"
    return f"{code} {phrase}"


def build_cors_headers(environ: dict, allowed_methods: str, restricted: bool = False) -> list:
    """Build CORS response headers.

    When `ALLOWED_ORIGINS` is set or `restricted=True`, reflects matching origins
    only and fails closed (omits Access-Control-Allow-Origin) for untrusted origins.
    """
    origin = (environ.get("HTTP_ORIGIN") or "").strip()
    env_raw = os.environ.get("ALLOWED_ORIGINS", "").strip()
    allowed_set = set()
    if env_raw:
        allowed_set = {o.strip().rstrip("/") for o in env_raw.split(",") if o.strip()}

    allow_origin = None
    vary_origin = False

    allow_local_fallback = os.environ.get("VERCEL_ENV", "").strip().lower() != "production"

    if allowed_set:
        vary_origin = True
        norm_origin = origin.rstrip("/")
        if norm_origin and (norm_origin in allowed_set or (allow_local_fallback and _is_local_origin(origin))):
            allow_origin = origin
    elif restricted:
        vary_origin = True
        derived = set()
        for env_key in ("VERCEL_PROJECT_PRODUCTION_URL", "VERCEL_URL", "VERCEL_BRANCH_URL"):
            val = os.environ.get(env_key, "").strip()
            if val:
                derived.add((val if val.startswith("http") else f"https://{val}").rstrip("/"))
        norm_origin = origin.rstrip("/")
        if norm_origin and (norm_origin in derived or (allow_local_fallback and _is_local_origin(origin))):
            allow_origin = origin
    else:
        allow_origin = "*"

    headers = []
    if allow_origin:
        headers.append(("Access-Control-Allow-Origin", allow_origin))
    headers.extend([
        ("Access-Control-Allow-Methods", allowed_methods),
        ("Access-Control-Allow-Headers", "Content-Type, Authorization"),
    ])
    if vary_origin:
        headers.append(("Vary", "Origin"))
    return headers


def _is_local_origin(origin: str) -> bool:
    try:
        p = urllib.parse.urlparse(origin)
        return p.scheme in ("http", "https") and p.hostname in ("localhost", "127.0.0.1", "::1")
    except Exception:
        return False


def read_wsgi_body(environ: dict, max_bytes: int = MAX_BODY_BYTES) -> bytes:
    """Safely read bounded WSGI request body, raising PayloadTooLargeError if oversized."""
    wsgi_input = environ.get("wsgi.input")
    if wsgi_input is None:
        return b""

    raw_cl = (environ.get("CONTENT_LENGTH") or "").strip()
    if raw_cl:
        try:
            content_length = int(raw_cl)
        except (ValueError, TypeError) as exc:
            raise ValueError("Invalid Content-Length") from exc
        if content_length < 0:
            raise ValueError("Invalid Content-Length")
        if content_length > max_bytes:
            raise PayloadTooLargeError("Payload too large")
        return wsgi_input.read(content_length) if content_length > 0 else b""

    # Chunked or unspecified Content-Length: bounded read
    data = wsgi_input.read(max_bytes + 1)
    if data is None:
        return b""
    if len(data) > max_bytes:
        raise PayloadTooLargeError("Payload too large")
    return data


def wsgi_json_response(
    start_response,
    status_code: int,
    payload,
    cors_headers: list = None,
    extra_headers: list = None,
    head_only: bool = False,
) -> list:
    body = payload if isinstance(payload, (bytes, bytearray)) else json.dumps(payload, ensure_ascii=False).encode("utf-8")
    headers = [("Content-Type", "application/json; charset=utf-8")]
    if cors_headers:
        headers.extend(cors_headers)
    if extra_headers:
        headers.extend(extra_headers)
    headers.append(("Content-Length", str(len(body))))
    start_response(_status_line(status_code), headers)
    return [b""] if head_only else [bytes(body)]


def wsgi_options_response(start_response, cors_headers: list, extra_headers: list = None) -> list:
    headers = list(cors_headers or [])
    if extra_headers:
        headers.extend(extra_headers)
    start_response("200 OK", headers)
    return [b""]


def wsgi_method_not_allowed(start_response, allowed: str, cors_headers: list) -> list:
    return wsgi_json_response(
        start_response,
        405,
        {"ok": False, "error": "Method Not Allowed"},
        cors_headers=cors_headers,
        extra_headers=[("Allow", allowed), ("Cache-Control", "no-store")],
    )
