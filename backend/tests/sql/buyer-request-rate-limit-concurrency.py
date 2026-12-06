import hashlib
import json
import os
import threading
from concurrent.futures import ThreadPoolExecutor

import psycopg


DB = os.environ["DATABASE_URL"]


def digest(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def payload(contact_hash: str, key: str) -> dict:
    return {
        "category": "residential construction",
        "requirement": "Need a home construction contractor for a renovation project",
        "customer_location": "Pune",
        "customer_name": "Synthetic Integration Test",
        "phone": "9000000001",
        "contact_hash": contact_hash,
        "dedupe_key": digest(key),
        "consent_at": "2026-12-06T12:00:00Z",
    }


def decode_json(value):
    return json.loads(value) if isinstance(value, str) else value


def call_request(data: dict):
    with psycopg.connect(DB, autocommit=True) as conn:
        result = conn.execute(
            "select public.submit_urbanleads_buyer_request(%s::jsonb)",
            (json.dumps(data),),
        ).fetchone()[0]
        return decode_json(result)


def main():
    contact = digest("synthetic-concurrency-contact")
    with psycopg.connect(DB, autocommit=True) as conn:
        for i in range(4):
            conn.execute(
                """insert into public.urbanleads_buyer_request_attempts
                   (contact_hash,dedupe_key) values (%s,%s)""",
                (contact, digest(f"prior-attempt-{i}")),
            )

    # Two simultaneous submissions compete for the single remaining slot.
    barrier = threading.Barrier(2)

    def concurrent_call(i: int):
        barrier.wait(timeout=10)
        return call_request(payload(contact, f"concurrent-attempt-{i}"))

    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(concurrent_call, (1, 2)))

    accepted = [r for r in responses if r.get("success") and not r.get("rate_limited")]
    limited = [r for r in responses if r.get("rate_limited")]
    assert len(accepted) == 1, f"expected exactly one accepted attempt: {responses}"
    assert len(limited) == 1, f"expected exactly one rate-limited attempt: {responses}"
    accepted_key = next(
        data["dedupe_key"]
        for data in (payload(contact, "concurrent-attempt-1"), payload(contact, "concurrent-attempt-2"))
        if call_key_exists(data["dedupe_key"])
    )

    with psycopg.connect(DB, autocommit=True) as conn:
        count = conn.execute(
            "select count(*) from public.urbanleads_buyer_request_attempts where contact_hash=%s",
            (contact,),
        ).fetchone()[0]
        assert count == 5, f"unmatched attempt must count toward limit; got {count}"
        request_count = conn.execute(
            "select count(*) from public.urbanleads_buyer_requests where contact_hash=%s",
            (contact,),
        ).fetchone()[0]
        assert request_count == 0, "no-match request rows should not be retained"

    # A retry of the accepted dedupe key remains a duplicate even at the limit.
    duplicate = call_request(payload(contact, "concurrent-attempt-1" if call_key_exists(payload(contact, "concurrent-attempt-1")["dedupe_key"]) else "concurrent-attempt-2"))
    assert duplicate.get("duplicate") is True, f"retry should be duplicate: {duplicate}"
    limited_again = call_request(payload(contact, "sixth-distinct-attempt"))
    assert limited_again.get("rate_limited") is True, f"sixth distinct attempt should be limited: {limited_again}"

    other_contact = digest("synthetic-independent-contact")
    independent = call_request(payload(other_contact, "independent-contact-attempt"))
    assert independent.get("success") is True and independent.get("matched_business_count") == 0

    # Hash-only retention cleanup deletes rows older than 48 hours.
    old_hash, old_key = digest("old-contact"), digest("old-attempt")
    with psycopg.connect(DB, autocommit=True) as conn:
        conn.execute(
            """insert into public.urbanleads_buyer_request_attempts
               (contact_hash,dedupe_key,created_at)
               values (%s,%s,now()-interval '49 hours')""",
            (old_hash, old_key),
        )
        deleted = conn.execute(
            "select public.purge_urbanleads_buyer_request_attempts()"
        ).fetchone()[0]
        remains = conn.execute(
            "select count(*) from public.urbanleads_buyer_request_attempts where dedupe_key=%s",
            (old_key,),
        ).fetchone()[0]
        assert deleted >= 1 and remains == 0, "48-hour cleanup did not remove old hash row"

        assert conn.execute(
            "select count(*) from cron.job where jobname='urbanleads-buyer-request-attempt-cleanup' and schedule='0 3 * * *'"
        ).fetchone()[0] == 1, "expected exactly one daily cleanup cron job"
        assert conn.execute(
            "select has_function_privilege('anon','public.submit_urbanleads_buyer_request(jsonb)','EXECUTE')"
        ).fetchone()[0] is False, "anon must not execute buyer request RPC"
        assert conn.execute(
            "select has_function_privilege('service_role','public.submit_urbanleads_buyer_request(jsonb)','EXECUTE')"
        ).fetchone()[0] is True, "service_role must execute buyer request RPC"
        assert conn.execute(
            "select has_table_privilege('anon','public.urbanleads_buyer_request_attempts','SELECT')"
        ).fetchone()[0] is False, "anon must not read attempt ledger"

    bad = payload(digest("invalid-hash-test"), "invalid-hash-key")
    bad["contact_hash"] = "NOT-A-SHA256"
    try:
        call_request(bad)
    except psycopg.Error:
        pass
    else:
        raise AssertionError("malformed contact hash should be rejected")

    print("PASS: concurrency, unmatched-attempt rate limit, duplicate idempotency, independent contacts, 48h retention, cron and permission boundaries")


def call_key_exists(key: str) -> bool:
    with psycopg.connect(DB) as conn:
        return conn.execute(
            "select exists(select 1 from public.urbanleads_buyer_request_attempts where dedupe_key=%s)",
            (key,),
        ).fetchone()[0]


if __name__ == "__main__":
    main()
