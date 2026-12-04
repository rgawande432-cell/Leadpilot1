"""Token-protected WSGI wrapper for the SearXNG application."""
from collections import deque
import hmac
import os
import time

from flask import jsonify, request
from searx.webapp import app

WINDOW_SECONDS = 60
MAX_REQUESTS_PER_WINDOW = 30
recent_requests = deque()


class TrustedPeerIPMiddleware:
    """Set SearXNG's peer IP before any Flask/SearXNG hooks execute."""

    def __init__(self, application):
        self.application = application

    def __call__(self, environ, start_response):
        # Record only header presence for an authenticated diagnostic route.
        # Never log or return raw client IP values.
        environ["urbanleads.incoming_x_forwarded_for"] = bool(environ.get("HTTP_X_FORWARDED_FOR"))
        environ["urbanleads.incoming_x_real_ip"] = bool(environ.get("HTTP_X_REAL_IP"))
        peer_ip = environ.get("REMOTE_ADDR")
        if peer_ip:
            # Always overwrite forwarded headers supplied by the caller.
            environ["HTTP_X_REAL_IP"] = str(peer_ip)[:64]
        return self.application(environ, start_response)


# WSGI middleware runs before Flask's before_request callbacks, including
# SearXNG bot-detection hooks.
app.wsgi_app = TrustedPeerIPMiddleware(app.wsgi_app)


@app.before_request
def urbanleads_gateway_guard():
    if request.path == "/healthz":
        return jsonify({
            "status": "ok",
            "service": "urbanleads-search-gateway",
            "search_configured": len(os.environ.get("SEARXNG_API_KEY", "")) >= 32,
        })

    if request.path not in ("/search", "/diagnostics/headers"):
        return ("Not Found", 404)

    if request.method != "GET":
        return ("Method Not Allowed", 405)

    expected = os.environ.get("SEARXNG_API_KEY", "")
    if len(expected) < 32:
        return ("Search gateway not configured", 503)

    supplied = request.headers.get("Authorization", "")
    if not hmac.compare_digest(supplied, "Bearer " + expected):
        return ("Unauthorized", 401)

    # Apply the same per-process request cap to search and diagnostics.
    now = time.monotonic()
    while recent_requests and recent_requests[0] <= now - WINDOW_SECONDS:
        recent_requests.popleft()
    if len(recent_requests) >= MAX_REQUESTS_PER_WINDOW:
        return ("Rate limit exceeded", 429)
    recent_requests.append(now)

    if request.path == "/diagnostics/headers":
        return jsonify({
            "status": "ok",
            "remote_addr_present": bool(request.environ.get("REMOTE_ADDR")),
            "incoming_x_forwarded_for_present": bool(request.environ.get("urbanleads.incoming_x_forwarded_for")),
            "incoming_x_real_ip_present": bool(request.environ.get("urbanleads.incoming_x_real_ip")),
            "effective_x_real_ip_present": bool(request.headers.get("X-Real-IP")),
        })

    if request.args.get("format") != "json":
        return ("JSON format required", 400)

    query = request.args.get("q", "")
    if not query or len(query) > 450:
        return ("Invalid query", 400)

    return None
