"""Private-by-token WSGI wrapper for the SearXNG application."""
from collections import deque
import hmac
import os
import time

from flask import jsonify, request
from searx.webapp import app

# The worker makes at most three sequential searches per business job.
# A global limit also protects the free public endpoint from accidental abuse.
WINDOW_SECONDS = 60
MAX_REQUESTS_PER_WINDOW = 30
recent_requests = deque()


@app.before_request
def urbanleads_gateway_guard():
    if request.path == "/healthz":
        return jsonify({"status": "ok", "service": "urbanleads-search-gateway"})

    if request.path != "/search":
        return ("Not Found", 404)

    if request.method != "GET":
        return ("Method Not Allowed", 405)

    now = time.monotonic()
    while recent_requests and recent_requests[0] <= now - WINDOW_SECONDS:
        recent_requests.popleft()
    if len(recent_requests) >= MAX_REQUESTS_PER_WINDOW:
        return ("Rate limit exceeded", 429)
    recent_requests.append(now)

    expected = os.environ.get("SEARXNG_API_KEY", "")
    supplied = request.headers.get("Authorization", "")
    if len(expected) < 32 or not hmac.compare_digest(supplied, "Bearer " + expected):
        return ("Unauthorized", 401)

    if request.args.get("format") != "json":
        return ("JSON format required", 400)

    query = request.args.get("q", "")
    if not query or len(query) > 450:
        return ("Invalid query", 400)

    return None
