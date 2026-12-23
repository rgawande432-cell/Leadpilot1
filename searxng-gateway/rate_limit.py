"""Process-local, thread-safe sliding-window limits for the search gateway."""
from collections import defaultdict, deque
import threading
import time


class SlidingWindowRateLimiter:
    """Enforce global and per-socket-peer caps within one process.

    Instances do not coordinate with one another. Deployments with multiple
    workers/instances need a shared atomic store before claiming a global cap.
    """

    def __init__(self, max_requests=30, window_seconds=60):
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._global = deque()
        self._by_peer = defaultdict(deque)
        self._lock = threading.Lock()

    def consume(self, peer_ip, now=None):
        current = time.monotonic() if now is None else now
        cutoff = current - self.window_seconds
        key = peer_ip or "unknown"

        with self._lock:
            while self._global and self._global[0] <= cutoff:
                self._global.popleft()

            peer_requests = self._by_peer[key]
            while peer_requests and peer_requests[0] <= cutoff:
                peer_requests.popleft()

            for stale_key in list(self._by_peer):
                if not self._by_peer[stale_key] or self._by_peer[stale_key][-1] <= cutoff:
                    del self._by_peer[stale_key]

            if len(self._global) >= self.max_requests:
                return False
            if len(peer_requests) >= self.max_requests:
                return False

            self._global.append(current)
            self._by_peer[key].append(current)
            return True
