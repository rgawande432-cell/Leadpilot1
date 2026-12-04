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


@app.before_request
def urbanleads_gateway_guard():
    if request.path == "/healthz":
        return jsonify({
            "status": "ok",
            "service": "urbanleads-search-gateway",
            "search_configured": len(os.environ.get("SEARXNG_API_KEY", "")) >= 32,
        })

    if request.path != "/search":
        return ("Not Found", 404)

    if request.method != "GET":
        return ("Method Not Allowed", 405)

    # SearXNG's bot-detection middleware expects a client IP header.
    # Do not trust caller-supplied X-Real-IP / X-Forwarded-For values:
    # derive the peer address from the Render-facing socket instead.
    peer_ip = request.remote_addr
    if peer_ip:
        request.environ["HTTP_X_REAL_IP"] = str(peer_ip)[:64]

    expected = os.environ.get("SEARXNG_API_KEY", "")
    if len(expected) < 32:
        return ("Search gateway not configured", 503)

    supplied = request.headers.get("Authorization", "")
    if not hmac.compare_digest(supplied, "Bearer " + expected):
        return ("Unauthorized", 401)

    if request.args.get("format") != "json":
        return ("JSON format required", 400)

    query = request.args.get("q", "")
    if not query or len(query) > 450:
        return ("Invalid query", 400)

    now = time.monotonic()
    while recent_requests and recent_requests[0] <= now - WINDOW_SECONDS:
        recent_requests.popleft()
    if len(recent_requests) >= MAX_REQUESTS_PER_WINDOW:
        return ("Rate limit exceeded", 429)
    recent_requests.append(now)

    return None
