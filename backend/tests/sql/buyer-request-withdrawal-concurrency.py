"""Isolated duplicate-revocation and matcher/revocation lock-race tests."""
import os
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor

import psycopg

DB = os.environ["DATABASE_URL"]


def add_request(request_id, dedupe, channel_hash):
    with psycopg.connect(DB, autocommit=True) as conn:
        conn.execute(
            """insert into public.urbanleads_buyer_requests
               (id,category,requirement,customer_location,customer_name,phone,email,dedupe_key,
                consent_at,consent_text,contact_verified_at,contact_verified_channel,
                contact_verified_hash,matched_business_count)
               values (%s,'modular kitchen','Need a modular kitchen quote for my home',
                'Baner, Pune','Synthetic Withdrawal Race','+919000000123','race@example.test',
                %s,now(),'Explicit buyer consent',now(),'phone',%s,0)""",
            (request_id, dedupe, channel_hash),
        )


def create_approval(request_id, channel_hash, challenge_id=None):
    challenge_id = challenge_id or uuid.uuid4()
    code_hash = "c" * 64
    proof_hash = "d" * 64
    with psycopg.connect(DB, autocommit=True) as conn:
        conn.execute(
            "select public.create_urbanleads_buyer_withdrawal_challenge(%s,%s,'phone',%s,%s)",
            (request_id, challenge_id, channel_hash, code_hash),
        )
        status = conn.execute(
            "select public.verify_urbanleads_buyer_withdrawal_challenge(%s,%s,%s,%s)",
            (challenge_id, request_id, channel_hash, code_hash),
        ).fetchone()[0]
        assert status == "verified", status
        bound = conn.execute(
            """select public.bind_urbanleads_buyer_withdrawal_proof
               (%s,%s,%s,%s,now()+interval '4 minutes')""",
            (challenge_id, request_id, channel_hash, proof_hash),
        ).fetchone()[0]
        assert bound is True
        result = conn.execute(
            "select public.approve_urbanleads_buyer_withdrawal(%s,'race-operator','Buyer verified and requested withdrawal')",
            (challenge_id,),
        ).fetchone()[0]
        assert result.get("success") is True, result
        return result["approval_id"]


def apply(approval_id):
    with psycopg.connect(DB, autocommit=True) as conn:
        return conn.execute(
            "select public.apply_urbanleads_buyer_withdrawal_approval(%s)",
            (approval_id,),
        ).fetchone()[0]


def test_duplicate_revocations_serialize():
    request_id = uuid.uuid4()
    channel_hash = "e" * 64
    add_request(request_id, "race-duplicate-" + str(request_id), channel_hash)
    approval_id = create_approval(request_id, channel_hash)
    barrier = threading.Barrier(2)

    def run():
        barrier.wait(timeout=10)
        return apply(approval_id)

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: run(), range(2)))
    assert all(r.get("success") is True for r in results), results
    assert sum(r.get("revoked") is True for r in results) == 1, results
    assert sum(r.get("already_applied") is True for r in results) == 1, results
    with psycopg.connect(DB) as conn:
        count = conn.execute(
            "select count(*) from public.urbanleads_buyer_request_revocation_audit where request_id=%s",
            (request_id,),
        ).fetchone()[0]
        assert count == 1, f"duplicate revocation wrote {count} audit rows"


def test_matcher_lock_then_revocation_cleans_new_match():
    request_id = uuid.uuid4()
    channel_hash = "f" * 64
    add_request(request_id, "race-match-first-" + str(request_id), channel_hash)
    approval_id = create_approval(request_id, channel_hash)
    business_id = uuid.uuid4()
    lead_id = uuid.uuid4()
    with psycopg.connect(DB, autocommit=True) as conn:
        conn.execute(
            "insert into public.businesses(id,owner_user_id,name) values (%s,%s,'Race Match Business')",
            (business_id, uuid.uuid4()),
        )

    matcher_conn = psycopg.connect(DB)
    matcher_conn.execute("BEGIN")
    locked = matcher_conn.execute(
        """select id from public.urbanleads_buyer_requests
           where id=%s and consent_at is not null and consent_text is not null
             and consent_revoked_at is null and matched_business_count<5
           for update skip locked""",
        (request_id,),
    ).fetchone()
    assert locked and locked[0] == request_id, "matcher did not acquire pending request row"
    matcher_conn.execute(
        """insert into public.leads(id,business_id,name,phone,email,message,source,status,qualification_status,qualification_notes)
           values (%s,%s,'Synthetic Race Buyer','+919000000123','race@example.test',
            'Need a modular kitchen quote for my home','UrbanLeads Buyer Request','New','Unreviewed','Pending buyer request')""",
        (lead_id, business_id),
    )
    matcher_conn.execute(
        """insert into public.urbanleads_buyer_request_matches(request_id,business_id,lead_id,match_score)
           values (%s,%s,%s,90)""",
        (request_id, business_id, lead_id),
    )
    matcher_conn.execute(
        """insert into public.leadpilot_followups(business_id,lead_id,lead_reference,due_at,note)
           values (%s,%s,%s,now()+interval '24 hours','Review and respond.')""",
        (business_id, lead_id, str(lead_id)),
    )
    matcher_conn.execute(
        "update public.urbanleads_buyer_requests set matched_business_count=1 where id=%s",
        (request_id,),
    )

    results, errors = [], []
    def revoke():
        try:
            results.append(apply(approval_id))
        except Exception as exc:
            errors.append(str(exc))
    worker = threading.Thread(target=revoke)
    worker.start()
    time.sleep(0.2)
    matcher_conn.commit()
    matcher_conn.close()
    worker.join(timeout=20)
    assert not errors and len(results) == 1, errors
    assert results[0].get("revoked") is True, results[0]
    with psycopg.connect(DB) as conn:
        lead = conn.execute("select phone,email,qualification_status from public.leads where id=%s",(lead_id,)).fetchone()
        assert lead == (None,None,"Consent revoked"), lead
        followup = conn.execute("select completed_at from public.leadpilot_followups where lead_id=%s",(lead_id,)).fetchone()
        assert followup and followup[0] is not None, followup
        notices = conn.execute("select count(*) from public.leadpilot_notifications where lead_id=%s",(lead_id,)).fetchone()[0]
        assert notices == 0, notices


def test_revocation_lock_makes_pending_matcher_skip_request():
    request_id = uuid.uuid4()
    channel_hash = "1" * 64
    add_request(request_id, "race-revoke-first-" + str(request_id), channel_hash)
    approval_id = create_approval(request_id, channel_hash)
    revoker = psycopg.connect(DB)
    revoker.execute("BEGIN")
    result = revoker.execute(
        "select public.apply_urbanleads_buyer_withdrawal_approval(%s)",
        (approval_id,),
    ).fetchone()[0]
    assert result.get("revoked") is True, result
    with psycopg.connect(DB) as matcher:
        skipped = matcher.execute(
            """select id from public.urbanleads_buyer_requests
               where id=%s and consent_at is not null and consent_text is not null
                 and consent_revoked_at is null and matched_business_count<5
               for update skip locked""",
            (request_id,),
        ).fetchone()
        assert skipped is None, "pending matcher did not skip row locked by revocation"
    revoker.commit()
    revoker.close()
    with psycopg.connect(DB) as matcher:
        after = matcher.execute(
            """select id from public.urbanleads_buyer_requests
               where id=%s and consent_at is not null and consent_text is not null
                 and consent_revoked_at is null and matched_business_count<5
               for update skip locked""",
            (request_id,),
        ).fetchone()
        assert after is None, "revoked request re-entered pending matching"


if __name__ == "__main__":
    test_duplicate_revocations_serialize()
    test_matcher_lock_then_revocation_cleans_new_match()
    test_revocation_lock_makes_pending_matcher_skip_request()
    print("PASS: duplicate revocations serialize to one immutable audit event; matcher/revocation races cannot leave post-revocation contactability")
