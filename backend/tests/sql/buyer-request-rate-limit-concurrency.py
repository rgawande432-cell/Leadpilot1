import hashlib
import json
import os
import threading
import time
from datetime import datetime, timezone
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


def assert_location_matching(conn):
    cases = [
        ("Baner, Pune, Maharashtra, India", "Pune, Maharashtra, India", True, "locality request may match city-only business"),
        ("Baner, Pune, Maharashtra, India", "Baner, Pune, Maharashtra, India", True, "exact locality match"),
        ("Hadapsar, Pune, Maharashtra, India", "Pimpri, Pune, Maharashtra, India", False, "different localities in same city"),
        ("Pune, Maharashtra, India", "Mumbai, Maharashtra, India", False, "shared state must not match different cities"),
        ("Pune, Maharashtra, India", "Pune", True, "city-only exact match"),
        ("Delhi, India", "Delhi", True, "Delhi remains a valid city"),
        ("Pimpri-Chinchwad, Pune, Maharashtra", "Pimpri Chinchwad, Pune", True, "hyphen and whitespace normalization"),
        ("New Town, Kolkata, West Bengal", "Old Town, Kolkata, West Bengal", False, "same city does not override conflicting locality"),
        ("Baner, Pune", "Mumbai, Maharashtra", False, "unrelated city rejected"),
        ("Pune, Maharashtra", "Pune, Gujarat", False, "conflicting states disambiguate same-named city components"),
    ]
    for buyer_location, business_location, expected, label in cases:
        actual = conn.execute(
            "select public.urbanleads_location_matches(%s,%s)",
            (buyer_location, business_location),
        ).fetchone()[0]
        assert actual is expected, (
            f"location matcher failed ({label}): buyer={buyer_location!r}, "
            f"business={business_location!r}, expected={expected}, actual={actual}"
        )


def assert_buyer_contact_preference_races():
    """Exercise both lock orderings between preference persistence and the matcher."""
    # No businesses exist yet when this runs, so each request is first retained as pending.
    first = payload(digest("synthetic-preference-race-one"), "preference-race-one")
    first.update({
        "category": "office furniture",
        "requirement": "Need an ergonomic office chair with lumbar support for my office.",
        "customer_name": "Synthetic Preference Race Buyer",
        "customer_location": "Pune, Maharashtra, India",
    })
    first_result = call_request(first)
    assert first_result.get("success") and first_result.get("pending_match") is True, (
        f"preference race fixture must begin as an unmatched retained request: {first_result}"
    )
    first_request_id = first_result["request_id"]

    with psycopg.connect(DB, autocommit=True) as conn:
        business_id = conn.execute(
            """insert into public.businesses
               (name,business_type,niche,description,location,services,public_listing_enabled,buyer_requests_enabled)
               values ('Preference Race Office Chair','Office Chair','Office furniture',
                 'Ergonomic office chair with lumbar support','Pune, Maharashtra, India',
                 array['ergonomic chair','lumbar support'],true,true)
               returning id"""
        ).fetchone()[0]

    lock_acquired = threading.Event()

    def matcher_holds_request_lock():
        with psycopg.connect(DB, application_name="urbanleads-pref-race-matcher") as conn:
            conn.execute(
                "select id from public.urbanleads_buyer_requests where id=%s for update",
                (first_request_id,),
            ).fetchone()
            lock_acquired.set()

            # Wait until the concurrent preference update is demonstrably blocked on our row lock.
            blocked = False
            for _ in range(100):
                with psycopg.connect(DB) as monitor:
                    wait_type = monitor.execute(
                        """select wait_event_type from pg_stat_activity
                           where application_name='urbanleads-pref-race-update'
                           order by query_start desc limit 1"""
                    ).fetchone()
                if wait_type and wait_type[0] == "Lock":
                    blocked = True
                    break
                time.sleep(0.05)
            assert blocked, "preference update did not block behind the matcher's request-row lock"

            conn.execute("select public.match_pending_urbanleads_buyer_requests(50)").fetchone()
            conn.commit()

    def persist_preference_after_lock():
        assert lock_acquired.wait(timeout=10), "matcher did not acquire the request lock"
        with psycopg.connect(DB, application_name="urbanleads-pref-race-update") as conn:
            conn.execute(
                "update public.urbanleads_buyer_requests set preferred_contact_method='whatsapp' where id=%s",
                (first_request_id,),
            )
            conn.commit()

    with ThreadPoolExecutor(max_workers=2) as pool:
        matcher_future = pool.submit(matcher_holds_request_lock)
        update_future = pool.submit(persist_preference_after_lock)
        matcher_future.result(timeout=30)
        update_future.result(timeout=30)

    with psycopg.connect(DB) as conn:
        first_value = conn.execute(
            """select l.preferred_contact_method
               from public.urbanleads_buyer_request_matches m
               join public.leads l on l.id=m.lead_id
               where m.request_id=%s and m.business_id=%s""",
            (first_request_id, business_id),
        ).fetchone()
        assert first_value and first_value[0] == "whatsapp", (
            f"matcher-wins race must converge to the buyer's committed WhatsApp preference: {first_value}"
        )

    # Opposite ordering: buyer preference commits before the matcher claims the request.
    second = payload(digest("synthetic-preference-race-two"), "preference-race-two")
    second.update({
        "category": "solar panel installation",
        "requirement": "Need solar panel installation for my home in Pune with a quotation.",
        "customer_name": "Synthetic Preference Before Match Buyer",
        "customer_location": "Pune, Maharashtra, India",
    })
    second_result = call_request(second)
    assert second_result.get("success") and second_result.get("pending_match") is True, (
        f"second preference race fixture must begin pending: {second_result}"
    )
    second_request_id = second_result["request_id"]
    with psycopg.connect(DB, autocommit=True) as conn:
        solar_business_id = conn.execute(
            """insert into public.businesses
               (name,business_type,niche,description,location,services,public_listing_enabled,buyer_requests_enabled)
               values ('Preference Before Match Solar','Solar Panel Installation','Solar panels',
                 'Solar panel installation and supply','Pune, Maharashtra, India',
                 array['solar panel installation'],true,true)
               returning id"""
        ).fetchone()[0]
        conn.execute(
            "update public.urbanleads_buyer_requests set preferred_contact_method='email' where id=%s",
            (second_request_id,),
        )
        conn.execute("select public.match_pending_urbanleads_buyer_requests(50)")

    with psycopg.connect(DB) as conn:
        second_value = conn.execute(
            """select l.preferred_contact_method
               from public.urbanleads_buyer_request_matches m
               join public.leads l on l.id=m.lead_id
               where m.request_id=%s and m.business_id=%s""",
            (second_request_id, solar_business_id),
        ).fetchone()
        assert second_value and second_value[0] == "email", (
            f"preference-first race must be copied by the matcher: {second_value}"
        )

    # Keep this test's fixtures from affecting the later independent matching scenarios.
    with psycopg.connect(DB, autocommit=True) as conn:
        request_ids = (first_request_id, second_request_id)
        lead_ids = [
            row[0] for row in conn.execute(
                "select lead_id from public.urbanleads_buyer_request_matches where request_id = any(%s)",
                (list(request_ids),),
            ).fetchall()
        ]
        if lead_ids:
            conn.execute("delete from public.leadpilot_notifications where lead_id = any(%s)", (lead_ids,))
            conn.execute("delete from public.leadpilot_followups where lead_id = any(%s)", (lead_ids,))
            conn.execute("delete from public.urbanleads_buyer_request_matches where request_id = any(%s)", (list(request_ids),))
            conn.execute("delete from public.leads where id = any(%s)", (lead_ids,))
        conn.execute("delete from public.urbanleads_buyer_requests where id = any(%s)", (list(request_ids),))
        conn.execute("delete from public.businesses where id = any(%s)", ([business_id, solar_business_id],))



def assert_concurrent_matcher_idempotency():
    """Two independent matcher sessions must fan out a pending request only once."""
    contact_hash = digest("synthetic-concurrent-matcher-contact")
    dedupe_key = digest("synthetic-concurrent-matcher-request")
    with psycopg.connect(DB, autocommit=True) as conn:
        business_id = conn.execute(
            """insert into public.businesses
               (name,business_type,niche,description,location,services,public_listing_enabled,buyer_requests_enabled)
               values ('Concurrent Matcher Engraving','Laser Engraving','Industrial Laser',
                 'Industrial laser engraving for metal nameplates','Kothrud, Pune',
                 array['industrial laser engraving','metal nameplates'],true,true)
               returning id"""
        ).fetchone()[0]
        request_id = conn.execute(
            """insert into public.urbanleads_buyer_requests
               (category,requirement,customer_location,customer_name,phone,email,
                contact_hash,dedupe_key,consent_at,consent_text,preferred_contact_method)
               values ('Industrial Laser Engraving',
                 'Need industrial laser engraving for custom metal nameplates',
                 'Kothrud, Pune','Concurrent Matcher Buyer','9000001234',
                 'concurrent-matcher@example.test',%s,%s,now(),
                 'Explicit synthetic consent for isolated concurrency test','phone_call')
               returning id""",
            (contact_hash,dedupe_key),
        ).fetchone()[0]

    barrier = threading.Barrier(2)

    def invoke_matcher():
        barrier.wait(timeout=10)
        with psycopg.connect(DB) as conn:
            result = conn.execute(
                "select public.match_pending_urbanleads_buyer_requests(50)"
            ).fetchone()[0]
            conn.commit()
            return decode_json(result)

    with ThreadPoolExecutor(max_workers=2) as pool:
        first = pool.submit(invoke_matcher)
        second = pool.submit(invoke_matcher)
        first_result = first.result(timeout=30)
        second_result = second.result(timeout=30)

    with psycopg.connect(DB) as conn:
        rows = conn.execute(
            """select m.business_id,m.lead_id
               from public.urbanleads_buyer_request_matches m
               where m.request_id=%s""",
            (request_id,),
        ).fetchall()
        assert len(rows) == 1 and rows[0][0] == business_id, (
            f"concurrent matcher runs must create one request/business match: {rows}; "
            f"results={first_result},{second_result}"
        )
        lead_id = rows[0][1]
        notification_count = conn.execute(
            """select count(*) from public.leadpilot_notifications
               where lead_id=%s and business_id=%s and notification_type='new_enquiry'""",
            (lead_id,business_id),
        ).fetchone()[0]
        followup_count = conn.execute(
            """select count(*) from public.leadpilot_followups
               where lead_id=%s and business_id=%s""",
            (lead_id,business_id),
        ).fetchone()[0]
        matched_count = conn.execute(
            "select matched_business_count from public.urbanleads_buyer_requests where id=%s",
            (request_id,),
        ).fetchone()[0]
        assert notification_count == 1, f"concurrent matcher duplicated notifications: {notification_count}"
        assert followup_count == 1, f"concurrent matcher duplicated follow-ups: {followup_count}"
        assert matched_count == 1, f"concurrent matcher count drifted: {matched_count}"

    # Remove only this isolated test's rows; do not touch unrelated fixtures.
    with psycopg.connect(DB, autocommit=True) as conn:
        conn.execute("delete from public.leadpilot_notifications where lead_id=%s",(lead_id,))
        conn.execute("delete from public.leadpilot_followups where lead_id=%s",(lead_id,))
        conn.execute("delete from public.urbanleads_buyer_request_matches where request_id=%s",(request_id,))
        conn.execute("delete from public.leads where id=%s",(lead_id,))
        conn.execute("delete from public.urbanleads_buyer_requests where id=%s",(request_id,))
        conn.execute("delete from public.businesses where id=%s",(business_id,))


def main():
    with psycopg.connect(DB) as conn:
        assert_location_matching(conn)

    assert_buyer_contact_preference_races()
    assert_concurrent_matcher_idempotency()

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
    accepted_attempt = next(
        attempt for attempt in (1, 2)
        if call_key_exists(payload(contact, f"concurrent-attempt-{attempt}")["dedupe_key"])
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
        assert request_count == 1, "consented no-match request must remain pending for retry matching"
        retained = conn.execute(
            """select id, consent_at, consent_text, matched_business_count
               from public.urbanleads_buyer_requests where contact_hash=%s""",
            (contact,),
        ).fetchone()
        assert retained is not None and retained[1] is not None and retained[2], (
            "pending request must retain explicit consent evidence"
        )
        assert retained[3] == 0, "unmatched request must remain at zero business matches"
        accepted_response = next(r for r in accepted if r.get("success"))
        assert accepted_response.get("request_id") == str(retained[0]), (
            "accepted pending response must return the retained request id"
        )
        assert accepted_response.get("pending_match") is True, (
            "accepted unmatched request must be marked pending_match"
        )

    # A retry of the accepted dedupe key remains a duplicate even at the limit.
    duplicate = call_request(payload(contact, f"concurrent-attempt-{accepted_attempt}"))
    assert duplicate.get("duplicate") is True, f"retry should be duplicate: {duplicate}"
    limited_again = call_request(payload(contact, "sixth-distinct-attempt"))
    assert limited_again.get("rate_limited") is True, f"sixth distinct attempt should be limited: {limited_again}"

    other_contact = digest("synthetic-independent-contact")
    independent = call_request(payload(other_contact, "independent-contact-attempt"))
    assert independent.get("success") is True and independent.get("matched_business_count") == 0
    independent_retry = call_request(payload(other_contact, "independent-contact-attempt"))
    assert independent_retry.get("duplicate") is True, f"unmatched retry should be idempotent: {independent_retry}"
    with psycopg.connect(DB) as conn:
        retained_other = conn.execute(
            """select consent_at, consent_text, matched_business_count
               from public.urbanleads_buyer_requests where contact_hash=%s""",
            (other_contact,),
        ).fetchone()
        assert retained_other is not None and retained_other[0] is not None and retained_other[1], (
            "independent consented unmatched request must be retained for retry matching"
        )
        assert retained_other[2] == 0, "unmatched request must not be marked as matched"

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

        for table in ("leads", "leadpilot_notifications", "leadpilot_followups"):
            assert conn.execute(
                "select has_table_privilege('anon',%s,'TRUNCATE')",
                (f"public.{table}",),
            ).fetchone()[0] is False, f"anon must not truncate {table}"
            for privilege in ("REFERENCES", "TRIGGER", "TRUNCATE"):
                assert conn.execute(
                    "select has_table_privilege('authenticated',%s,%s)",
                    (f"public.{table}", privilege),
                ).fetchone()[0] is False, f"authenticated must not have {privilege} on {table}"
        for table in ("urbanleads_buyer_requests", "urbanleads_buyer_request_matches", "urbanleads_buyer_request_attempts"):
            for role in ("anon", "authenticated"):
                assert conn.execute(
                    "select has_table_privilege(%s,%s,'SELECT')",
                    (role, f"public.{table}"),
                ).fetchone()[0] is False, f"{role} must not read {table}"

        for table in ("leads", "leadpilot_notifications", "leadpilot_followups"):
            for privilege in ("SELECT", "INSERT", "UPDATE", "DELETE"):
                assert conn.execute(
                    "select has_table_privilege('authenticated',%s,%s)",
                    (f"public.{table}", privilege),
                ).fetchone()[0] is True, f"authenticated owner workflow must retain {privilege} on {table}"
        for table in ("urbanleads_buyer_requests", "urbanleads_buyer_request_matches", "urbanleads_buyer_request_attempts"):
            assert conn.execute(
                "select has_table_privilege('service_role',%s,'SELECT')",
                (f"public.{table}",),
            ).fetchone()[0] is True, f"service_role must retain access to {table}"

    bad = payload(digest("invalid-hash-test"), "invalid-hash-key")
    bad["contact_hash"] = "NOT-A-SHA256"
    try:
        call_request(bad)
    except psycopg.Error:
        pass
    else:
        raise AssertionError("malformed contact hash should be rejected")

    # End-to-end match test: only opted-in businesses in the requested area receive a CRM lead.
    with psycopg.connect(DB, autocommit=True) as conn:
        eligible = conn.execute(
            """insert into public.businesses
               (name,business_type,niche,description,location,services,public_listing_enabled,buyer_requests_enabled)
               values ('Eligible Construction','Construction','Construction services','Residential construction','Pune, Maharashtra, India',array['home construction'],true,true)
               returning id"""
        ).fetchone()[0]
        opted_out = conn.execute(
            """insert into public.businesses
               (name,business_type,niche,description,location,services,public_listing_enabled,buyer_requests_enabled)
               values ('Opted Out Construction','Construction','Construction services','Residential construction','Pune, Maharashtra, India',array['home construction'],true,false)
               returning id"""
        ).fetchone()[0]
        wrong_area = conn.execute(
            """insert into public.businesses
               (name,business_type,niche,description,location,services,public_listing_enabled,buyer_requests_enabled)
               values ('Mumbai Construction','Construction','Construction services','Residential construction','Mumbai, Maharashtra, India',array['home construction'],true,true)
               returning id"""
        ).fetchone()[0]

    # Use a fresh connection for the additional negative-match fixtures. This keeps
    # fixture setup isolated from any connection state changed by preceding inserts.
    with psycopg.connect(DB, autocommit=True) as fixture_conn:
        hidden_listing = fixture_conn.execute(
            """insert into public.businesses
               (name,business_type,niche,description,location,services,public_listing_enabled,buyer_requests_enabled)
               values ('Hidden Construction','Construction','Construction services','Residential construction','Pune, Maharashtra, India',array['home construction'],false,true)
               returning id"""
        ).fetchone()[0]
        wrong_category = fixture_conn.execute(
            """insert into public.businesses
               (name,business_type,niche,description,location,services,public_listing_enabled,buyer_requests_enabled)
               values ('Pune Furniture','Furniture','Office furniture','Office furniture supplier','Pune, Maharashtra, India',array['office furniture'],true,true)
               returning id"""
        ).fetchone()[0]

    match_contact = digest("synthetic-buyer-match-contact")
    match_payload = payload(match_contact, "synthetic-buyer-match-request")
    match_payload.update({
        "requirement": "Need a residential construction contractor for a new home project in Pune.",
        "customer_name": "Synthetic Buyer Match Test",
        "consent_at": "2026-12-07T12:00:00Z",
        "intent_score": 82,
    })
    matched = call_request(match_payload)
    assert matched.get("success") is True and matched.get("matched_business_count") == 1, f"expected exactly one opted-in Pune match: {matched}"
    request_id = matched.get("request_id")
    assert request_id, "matched request should retain its request record"

    with psycopg.connect(DB) as conn:
        match_rows = conn.execute(
            "select business_id,lead_id from public.urbanleads_buyer_request_matches where request_id=%s",
            (request_id,),
        ).fetchall()
        assert len(match_rows) == 1 and match_rows[0][0] == eligible, f"opt-in/location filter failed: {match_rows}"
        lead = conn.execute(
            "select business_id,source,consent_at,consent_text,customer_location from public.leads where id=%s",
            (match_rows[0][1],),
        ).fetchone()
        assert lead is not None, "matching request must create a CRM lead"
        assert lead[0] == eligible and lead[1] == "UrbanLeads Buyer Request", f"unexpected CRM lead: {lead}"
        assert lead[2] is not None and "share" in lead[3].lower(), f"consent evidence missing: {lead}"
        assert lead[4] == "Pune", f"customer location missing from CRM lead: {lead}"

        notification = conn.execute(
            """select business_id,lead_id,notification_type,title
               from public.leadpilot_notifications where lead_id=%s""",
            (match_rows[0][1],),
        ).fetchone()
        assert notification is not None, "CRM lead must trigger an owner notification"
        assert notification[0] == eligible and notification[1] == match_rows[0][1], f"notification ownership/link mismatch: {notification}"
        assert notification[2] == "new_enquiry", f"unexpected notification type: {notification}"
        notification_body = conn.execute(
            "select message from public.leadpilot_notifications where lead_id=%s and notification_type='new_enquiry'",
            (match_rows[0][1],),
        ).fetchone()[0]
        assert "new home project" in notification_body.lower(), "owner notification should describe the enquiry"
        assert "9000000001" not in notification_body, "notification body must not duplicate buyer phone contact"
        assert "synthetic-buyer-match-contact" not in notification_body, "notification body must not expose contact hash"

        followup = conn.execute(
            """select business_id,lead_id,lead_reference,due_at,note,completed_at
               from public.leadpilot_followups where lead_id=%s""",
            (match_rows[0][1],),
        ).fetchone()
        assert followup is not None, "buyer-request CRM lead must schedule an owner follow-up"
        assert followup[0] == eligible and followup[1] == match_rows[0][1], f"follow-up ownership/link mismatch: {followup}"
        assert followup[2] == str(match_rows[0][1]), f"follow-up lead reference mismatch: {followup}"
        assert followup[3] is not None and followup[3] > datetime.now(timezone.utc), f"follow-up must be scheduled in the future: {followup}"
        assert "respond" in followup[4].lower() and followup[5] is None, f"unexpected initial follow-up state: {followup}"



    match_retry = call_request(match_payload)
    assert match_retry.get("duplicate") is True, f"same request retry should be idempotent: {match_retry}"

    with psycopg.connect(DB) as conn:
        notification_count = conn.execute(
            "select count(*) from public.leadpilot_notifications where lead_id=%s and notification_type='new_enquiry'",
            (match_rows[0][1],),
        ).fetchone()[0]
        assert notification_count == 1, f"duplicate retry must not create another owner notification: {notification_count}"

        followup_count = conn.execute(
            "select count(*) from public.leadpilot_followups where lead_id=%s",
            (match_rows[0][1],),
        ).fetchone()[0]
        assert followup_count == 1, f"duplicate retry must not create another follow-up: {followup_count}"


    assert opted_out != eligible and wrong_area != eligible
    assert hidden_listing != eligible and wrong_category != eligible
    with psycopg.connect(DB) as conn:
        matched_business_ids = {
            row[0] for row in conn.execute(
                "select business_id from public.urbanleads_buyer_request_matches where request_id=%s",
                (request_id,),
            ).fetchall()
        }
        assert hidden_listing not in matched_business_ids, "non-public business listing must not receive buyer data"
        assert wrong_category not in matched_business_ids, "different category must not receive buyer data"

    # Whole-word category matching: "AC" must not match the substring inside "back".
    with psycopg.connect(DB, autocommit=True) as conn:
        ac_business = conn.execute(
            """insert into public.businesses
               (name,business_type,niche,description,location,services,public_listing_enabled,buyer_requests_enabled)
               values ('Pune AC Repair','AC Repair','Air conditioning','AC repair and installation','Pune, Maharashtra, India',array['AC servicing'],true,true)
               returning id"""
        ).fetchone()[0]
        back_office = conn.execute(
            """insert into public.businesses
               (name,business_type,niche,description,location,services,public_listing_enabled,buyer_requests_enabled)
               values ('Back Office Furniture','Office Furniture','Furniture','Back office furniture supplier','Pune, Maharashtra, India',array['office furniture'],true,true)
               returning id"""
        ).fetchone()[0]

    ac_payload = payload(digest("synthetic-ac-buyer-contact"), "synthetic-ac-buyer-request")
    ac_payload.update({
        "category": "AC repair",
        "requirement": "Need an AC repair technician for my home this week.",
        "customer_name": "Synthetic AC Buyer Test",
        "customer_location": "Pune, Maharashtra, India",
    })
    ac_result = call_request(ac_payload)
    assert ac_result.get("success") is True and ac_result.get("matched_business_count") == 1, (
        f"AC repair must not match substring-only Back Office business: {ac_result}"
    )
    with psycopg.connect(DB) as conn:
        ac_matches = conn.execute(
            """select business_id from public.urbanleads_buyer_request_matches
               where request_id=%s""",
            (ac_result.get("request_id"),),
        ).fetchall()
        assert len(ac_matches) == 1 and ac_matches[0][0] == ac_business, (
            f"whole-word category match selected unexpected businesses: {ac_matches}"
        )
    assert back_office != ac_business


    # Regression: residential size and plural/singular terms must match opted-in property developers.
    with psycopg.connect(DB, autocommit=True) as conn:
        normalized = conn.execute(
            "select public.urbanleads_buyer_request_terms('2BHK flat',2,18)"
        ).fetchone()[0]
        assert normalized == ["flat"], f"2BHK and flat should normalize to one residential category: {normalized}"
        assert conn.execute("select public.urbanleads_buyer_request_terms('residential construction',2,18)").fetchone()[0] == ["residential", "construction"], "residential construction must not collapse to the flat category"
        assert conn.execute("select public.urbanleads_buyer_request_terms('residential flat',2,18)").fetchone()[0] == ["flat"], "residential flat should normalize to the flat category"
        creative_property = conn.execute(
            """insert into public.businesses
               (name,business_type,niche,description,location,services,public_listing_enabled,buyer_requests_enabled)
               values ('Creative Property Developer','Construction','Construction services',
                 'Creative construction is a real estate development company','Pune, Maharashtra, India',
                 array['Construction','development of flats'],true,true)
               returning id"""
        ).fetchone()[0]
        hari_property = conn.execute(
            """insert into public.businesses
               (name,business_type,niche,description,location,services,public_listing_enabled,buyer_requests_enabled)
               values ('Hari Property Developer','real estate','Service',
                 'Hari Construction company we created building and flat and sell to the customer in Pune',
                 'Pune, Maharashtra, India',array['construction building','homes','flats'],true,true)
               returning id"""
        ).fetchone()[0]

    property_payload = payload(
        digest("synthetic-property-buyer-contact"),
        "synthetic-property-buyer-request",
    )
    property_payload.update({
        "category": "2BHK flat",
        "requirement": "Looking to buy a 2BHK flat in Pune within my budget. Please share current price and site visit details.",
        "customer_name": "Synthetic Property Buyer Test",
        "customer_location": "Pune, Maharashtra, India",
    })
    property_result = call_request(property_payload)
    assert property_result.get("success") is True and property_result.get("matched_business_count") == 2, (
        f"2BHK flat buyer request should match both opted-in Pune property developers: {property_result}"
    )
    residential_flat_payload = payload(
        digest("synthetic-residential-flat-buyer-contact"),
        "synthetic-residential-flat-buyer-request",
    )
    residential_flat_payload.update({
        "category": "residential flat",
        "requirement": "Looking for a residential flat in Pune with a 2BHK layout. Please share pricing and viewing details.",
        "customer_name": "Synthetic Residential Flat Buyer Test",
        "customer_location": "Pune, Maharashtra, India",
    })
    residential_flat_result = call_request(residential_flat_payload)
    assert residential_flat_result.get("success") is True and residential_flat_result.get("matched_business_count") == 2, (
        f"residential flat should match property developers without construction-only false positives: {residential_flat_result}"
    )
    with psycopg.connect(DB) as conn:
        property_matches = conn.execute(
            """select business_id,lead_id from public.urbanleads_buyer_request_matches
               where request_id=%s""",
            (property_result.get("request_id"),),
        ).fetchall()
        assert {row[0] for row in property_matches} == {creative_property, hari_property}, (
            f"residential buyer request matched unexpected businesses: {property_matches}"
        )
        assert len(property_matches) == 2, f"expected two property developer CRM matches: {property_matches}"
        assert conn.execute(
            "select count(*) from public.leads where id = any(%s)",
            ([row[1] for row in property_matches],),
        ).fetchone()[0] == 2, "each opted-in property match should create one CRM lead"

    # Ranking and five-business cap: exact multi-token category matches outrank a
    # weak one-token overlap, even when the weak candidate was created first.
    with psycopg.connect(DB, autocommit=True) as conn:
        weak_solar = conn.execute(
            """insert into public.businesses
               (name,business_type,niche,description,location,services,public_listing_enabled,buyer_requests_enabled)
               values ('Solar Weak Overlap','Solar services','Solar','Solar maintenance only','Pune, Maharashtra, India',array['solar maintenance'],true,true)
               returning id"""
        ).fetchone()[0]
        solar_strong = conn.execute(
            """insert into public.businesses
               (name,business_type,niche,description,location,services,public_listing_enabled,buyer_requests_enabled)
               values ('Solar Exact Match','Solar Panel Installation','Solar panels','Solar panel installation and commissioning','Pune, Maharashtra, India',array['solar panels','installation'],true,true)
               returning id"""
        ).fetchone()[0]
        for n in range(1, 5):
            conn.execute(
                """insert into public.businesses
                   (name,business_type,niche,description,location,services,public_listing_enabled,buyer_requests_enabled)
                   values (%s,'Solar Panel Services','Solar panels','Solar panel supply and support','Pune, Maharashtra, India',array['solar panels'],true,true)""",
                (f"Solar Multi Match {n}",),
            )

    solar_payload = payload(digest("synthetic-solar-buyer-contact"), "synthetic-solar-buyer-request")
    solar_payload.update({
        "category": "solar panel installation",
        "requirement": "Need solar panel installation for my home in Pune. Please share a quotation.",
        "customer_name": "Synthetic Solar Buyer Test",
        "customer_location": "Pune, Maharashtra, India",
        "budget": "₹500",
        "timeline": "Flexible",
    })
    solar_result = call_request(solar_payload)
    assert solar_result.get("success") is True and solar_result.get("matched_business_count") == 5, (
        f"expected at most five ranked eligible solar matches: {solar_result}"
    )
    with psycopg.connect(DB) as conn:
        ranked = conn.execute(
            """select business_id,match_score from public.urbanleads_buyer_request_matches
               where request_id=%s order by match_score desc, business_id""",
            (solar_result.get("request_id"),),
        ).fetchall()
        assert len(ranked) == 5, f"five-business cap not enforced: {ranked}"
        ranked_ids = [row[0] for row in ranked]
        assert solar_strong in ranked_ids, f"exact multi-token match was not selected: {ranked}"
        assert weak_solar not in ranked_ids, f"weak one-token overlap outranked stronger matches: {ranked}"
        assert ranked[0][1] > ranked[-1][1], f"match relevance scores were not differentiated: {ranked}"

    # Requirement relevance breaks ties between businesses with the same category fit.
    with psycopg.connect(DB, autocommit=True) as conn:
        standard_chair = conn.execute(
            """insert into public.businesses
               (name,business_type,niche,description,location,services,public_listing_enabled,buyer_requests_enabled)
               values ('Standard Office Chair Store','Office Chair','Office furniture','Standard office chair sales','Pune, Maharashtra, India',array['office chair supply'],true,true)
               returning id"""
        ).fetchone()[0]
        ergonomic_chair = conn.execute(
            """insert into public.businesses
               (name,business_type,niche,description,location,services,public_listing_enabled,buyer_requests_enabled)
               values ('Ergonomic Chair Specialist','Office Chair','Office furniture','Ergonomic office chair with lumbar support','Pune, Maharashtra, India',array['ergonomic chair','lumbar support'],true,true)
               returning id"""
        ).fetchone()[0]

    chair_payload = payload(digest("synthetic-chair-buyer-contact"), "synthetic-chair-buyer-request")
    chair_payload.update({
        "category": "office chair",
        "requirement": "Need an ergonomic office chair with lumbar support for my home.",
        "customer_name": "Synthetic Chair Buyer Test",
        "customer_location": "Pune, Maharashtra, India",
    })
    chair_result = call_request(chair_payload)
    assert chair_result.get("success") is True and chair_result.get("matched_business_count") == 2, (
        f"both category-qualified chair businesses should match: {chair_result}"
    )
    with psycopg.connect(DB) as conn:
        chair_ranked = conn.execute(
            """select business_id,match_score from public.urbanleads_buyer_request_matches
               where request_id=%s order by match_score desc, business_id""",
            (chair_result.get("request_id"),),
        ).fetchall()
        assert len(chair_ranked) == 2, f"expected two category-qualified chair matches: {chair_ranked}"
        assert chair_ranked[0][0] == ergonomic_chair, (
            f"explicit requirement/service relevance should rank the ergonomic specialist first: {chair_ranked}"
        )
        assert chair_ranked[0][1] > chair_ranked[1][1], (
            f"requirement relevance should increase review priority score: {chair_ranked}"
        )
    assert standard_chair != ergonomic_chair

    # Confirm the notification idempotency constraint is enforced by the database.
    with psycopg.connect(DB) as conn:
        unique_notification_index = conn.execute(
            """select i.indisunique
               from pg_index i
               join pg_class c on c.oid=i.indexrelid
               where c.relname='leadpilot_notifications_lead_unique'"""
        ).fetchone()
        assert unique_notification_index is not None and unique_notification_index[0] is True, (
            "new-enquiry notifications require a unique lead/type guard"
        )

    print("PASS: concurrency, rate limits, dedupe, retention, permissions, exact location/category matching, listing eligibility, relevance ranking, budget/timeline neutrality, five-business cap, consent evidence, notification privacy/idempotency and owner follow-up")


def call_key_exists(key: str) -> bool:
    with psycopg.connect(DB) as conn:
        return conn.execute(
            "select exists(select 1 from public.urbanleads_buyer_request_attempts where dedupe_key=%s)",
            (key,),
        ).fetchone()[0]


if __name__ == "__main__":
    main()
