"""Concurrent one-time buyer OTP proof consumption against isolated PostgreSQL."""
import hashlib
import os
import threading
import uuid
from datetime import datetime, timedelta, timezone

import psycopg
from psycopg.types.json import Jsonb

DATABASE_URL = os.environ["DATABASE_URL"]
draft_id, challenge_id = uuid.uuid4(), uuid.uuid4()
channel_hash = hashlib.sha256(b"919000000002").hexdigest()
code_hash = hashlib.sha256(b"synthetic-code").hexdigest()
proof_hash = hashlib.sha256(b"synthetic-signed-proof").hexdigest()
payload = {
    "category": "cement",
    "customer_location": "Baner, Pune",
    "requirement": "Need 100 bags of PPC cement for home construction",
    "customer_name": "Synthetic Concurrent OTP",
    "phone": "+919000000002",
    "contact_hash": hashlib.sha256(b"synthetic-concurrent-buyer").hexdigest(),
    "dedupe_key": hashlib.sha256(str(uuid.uuid4()).encode()).hexdigest(),
    "intent_score": 65,
    "consent_at": datetime.now(timezone.utc).isoformat(),
    "otp_channel_kind": "phone",
    "otp_channel_hash": channel_hash,
}

with psycopg.connect(DATABASE_URL) as conn:
    conn.execute("select public.create_urbanleads_buyer_request_draft(%s,%s)", (draft_id, Jsonb(payload)))
    conn.execute(
        "select public.create_urbanleads_buyer_request_otp(%s,%s,'phone',%s,%s)",
        (challenge_id, draft_id, channel_hash, code_hash),
    )
    status = conn.execute(
        "select public.verify_urbanleads_buyer_request_otp(%s,%s,%s,%s)",
        (challenge_id, draft_id, channel_hash, code_hash),
    ).fetchone()[0]
    assert status == "verified", status
    bound = conn.execute(
        "select public.bind_urbanleads_buyer_request_otp_proof(%s,%s,%s,%s,now()+interval '4 minutes')",
        (challenge_id, draft_id, channel_hash, proof_hash),
    ).fetchone()[0]
    assert bound is True

barrier = threading.Barrier(2)
results = []
errors = []

def consume():
    try:
        with psycopg.connect(DATABASE_URL) as conn:
            barrier.wait(timeout=10)
            result = conn.execute(
                "select public.consume_urbanleads_buyer_request_otp_proof(%s,%s,%s)",
                (challenge_id, draft_id, proof_hash),
            ).fetchone()[0]
            results.append(result)
    except Exception as exc:  # surfaced as a failed assertion below
        errors.append(str(exc))

threads = [threading.Thread(target=consume) for _ in range(2)]
for thread in threads:
    thread.start()
for thread in threads:
    thread.join(timeout=20)

assert not errors, errors
assert len(results) == 2, results
successes = [r for r in results if r.get("success") is True]
failures = [r for r in results if r.get("success") is False]
assert len(successes) == 1, results
assert len(failures) == 1 and failures[0].get("error") == "draft_unavailable", results
print("PASS: concurrent duplicate OTP proof consumption submitted exactly once")
