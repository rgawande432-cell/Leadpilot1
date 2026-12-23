import concurrent.futures
import os
import sys
import threading
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
from rate_limit import SlidingWindowRateLimiter


class SlidingWindowRateLimiterTests(unittest.TestCase):
    def test_per_peer_and_global_caps(self):
        limiter = SlidingWindowRateLimiter(max_requests=3, window_seconds=60)
        self.assertTrue(limiter.consume("peer-a", now=100))
        self.assertTrue(limiter.consume("peer-a", now=101))
        self.assertTrue(limiter.consume("peer-b", now=102))
        self.assertFalse(limiter.consume("peer-a", now=103))
        self.assertFalse(limiter.consume("peer-c", now=104))  # global cap
        self.assertTrue(limiter.consume("peer-a", now=161))  # expired window

    def test_concurrent_requests_cannot_exceed_cap(self):
        limit = 30
        limiter = SlidingWindowRateLimiter(max_requests=limit, window_seconds=60)
        barrier = threading.Barrier(80)

        def attempt(_):
            barrier.wait()
            return limiter.consume("same-peer", now=100)

        with concurrent.futures.ThreadPoolExecutor(max_workers=80) as pool:
            results = list(pool.map(attempt, range(80)))

        self.assertEqual(sum(results), limit)

    def test_different_peers_are_still_subject_to_global_cap(self):
        limiter = SlidingWindowRateLimiter(max_requests=2, window_seconds=60)
        self.assertTrue(limiter.consume("peer-a", now=100))
        self.assertTrue(limiter.consume("peer-b", now=101))
        self.assertFalse(limiter.consume("peer-c", now=102))

    def test_separate_instances_do_not_share_state(self):
        first_worker = SlidingWindowRateLimiter(max_requests=2, window_seconds=60)
        second_worker = SlidingWindowRateLimiter(max_requests=2, window_seconds=60)
        self.assertTrue(first_worker.consume("peer-a", now=100))
        self.assertTrue(first_worker.consume("peer-a", now=101))
        self.assertFalse(first_worker.consume("peer-a", now=102))
        # Explicitly document the limitation: a second worker has independent
        # memory and can accept its own cap. This is not a distributed limit.
        self.assertTrue(second_worker.consume("peer-a", now=102))
        self.assertTrue(second_worker.consume("peer-a", now=103))


if __name__ == "__main__":
    unittest.main()
