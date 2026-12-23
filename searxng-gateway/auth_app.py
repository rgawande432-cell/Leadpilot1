"""Token-protected WSGI wrapper for the SearXNG application."""
from collections import defaultdict, deque
import hmac
import ipaddress
import os
import threading
import time

from flask import jsonify, request
from searx.webapp import app

WINDOW_SECONDS = 60
MAX_REQUESTS_PER_WINDOW = 30
recent_requests = deque()
requests_by_peer = defaultdict(deque)
rate_limit_lock = threading.Lock()


class TrustedPeerIPMiddleware:
    """Use only the socket peer; public forwarding headers are untrusted."""

    def __init__(self, application):
        self.application = application

    def __call__(self, environ, start_response):
        # Record header presence only. No raw addresses are logged or returned.
        environ["urbanleads.incoming_x_forwarded_for"] = bool(environ.get("HTTP_X_FORWARDED_FOR"))
        environ["urbanleads.incoming_x_real_ip"] = bool(environ.get("HTTP_X_REAL_IP"))
        environ["urbanleads.incoming_cf_connecting_ip"] = bool(environ.get("HTTP_CF_CONNECTING_IP"))

        # The Render origin is publicly reachable, so a caller can forge every
        # forwarding header. Until a platform-authenticated proxy identity is
        # independently verified, the socket peer is the only trust source.
        raw_peer_ip = (environ.get("REMOTE_ADDR") or "").strip()
        try:
            peer_ip = str(ipaddress.ip_address(raw_peer_ip))
        except ValueError:
            peer_ip = ""

        # SearXNG prefers X-Forwarded-For over X-Real-IP. Remove all untrusted
        # forwarding values and replace X-Real-IP only with the socket peer.
        environ.pop("HTTP_X_FORWARDED_FOR", None)
        environ.pop("HTTP_CF_CONNECTING_IP", None)
        if peer_ip:
            environ["REMOTE_ADDR"] = peer_ip
            environ["HTTP_X_REAL_IP"] = peer_ip
        else:
            environ["REMOTE_ADDR"] = ""
            environ.pop("HTTP_X_REAL_IP", None)

        # A public Render reverse proxy may make all visitors share one peer IP.
        # In that case this intentionally limits the proxy cohort as one peer;
        # do not recover end-user IPs from unverified request headers.
        environ["urbanleads.trusted_cf_connecting_ip"] = False
        environ["urbanleads.rate_limit_peer"] = peer_ip or "unknown"
        return self.application(environ, start_response)


app.wsgi_app = TrustedPeerIPMiddleware(app.wsgi_app)


def _consume_rate_limit(peer_ip, now=None):
    """Atomically enforce global and per-socket-peer process-local caps."""
    current = time.monotonic() if now is None else now
    cutoff = current - WINDOW_SECONDS
    key = peer_ip or "unknown"

    with rate_limit_lock:
        while recent_requests and recent_requests[0] <= cutoff:
            recent_requests.popleft()

        peer_requests = requests_by_peer[key]
        while peer_requests and peer_requests[0] <= cutoff:
            peer_requests.popleft()

        # Bound stale peer-key growth during quiet periods.
        for stale_key in list(requests_by_peer):
            if not requests_by_peer[stale_key] or requests_by_peer[stale_key][-1] <= cutoff:
                del requests_by_peer[stale_key]

        if len(recent_requests) >= MAX_REQUESTS_PER_WINDOW:
            return False
        if len(peer_requests) >= MAX_REQUESTS_PER_WINDOW:
            return False

        recent_requests.append(current)
        requests_by_peer[key].append(current)
        return True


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

    if not _consume_rate_limit(request.environ.get("urbanleads.rate_limit_peer", "unknown")):
        return ("Rate limit exceeded", 429)

    if request.path == "/diagnostics/headers":
        return jsonify({
            "status": "ok",
            "remote_addr_present": bool(request.environ.get("REMOTE_ADDR")),
            "incoming_x_forwarded_for_present": bool(request.environ.get("urbanleads.incoming_x_forwarded_for")),
            "incoming_x_real_ip_present": bool(request.environ.get("urbanleads.incoming_x_real_ip")),
            "incoming_cf_connecting_ip_present": bool(request.environ.get("urbanleads.incoming_cf_connecting_ip")),
            "trusted_cf_connecting_ip_used": False,
            "effective_x_real_ip_present": bool(request.headers.get("X-Real-IP")),
        })

    if request.args.get("format") != "json":
        return ("JSON format required", 400)

    query = request.args.get("q", "")
    if not query or len(query) > 450:
        return ("Invalid query", 400)

    return None
