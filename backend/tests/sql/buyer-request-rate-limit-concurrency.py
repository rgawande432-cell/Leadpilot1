    independent = call_request(payload(other_contact, "independent-contact-attempt"))
    assert independent.get("success") is True and independent.get("matched_business_count") == 0
    independent_retry = call_request(payload(other_contact, "independent-contact-attempt"))
    assert independent_retry.get("duplicate") is True, f"unmatched retry should be idempotent: {independent_retry}"
    with psycopg.connect(DB) as conn:
        assert conn.execute(
            "select count(*) from public.urbanleads_buyer_requests where contact_hash=%s",
            (other_contact,),
        ).fetchone()[0] == 0, "unmatched buyer request must not retain contact details"
