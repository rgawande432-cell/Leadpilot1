begin;

do $test$
declare
  v_payload jsonb;
  v_result jsonb;
  v_retry jsonb;
  v_request_id uuid;
  v_match_count integer;
  v_notification_count integer;
  v_followup_count integer;
  v_distinct_businesses integer;
begin
  -- Six deliberately equivalent, opted-in fixtures prove the hard five-recipient ceiling.
  insert into public.businesses(
    name,business_type,niche,description,location,services,
    public_listing_enabled,buyer_requests_enabled
  )
  select
    'UL Fanout Fixture ' || n,
    'Acoustic Ceiling Installation',
    'Acoustic ceiling',
    'Residential acoustic ceiling installation and soundproof ceiling panels',
    'Aundh, Pune, Maharashtra, India',
    array['acoustic ceiling installation','soundproof ceiling panels'],
    true,true
  from generate_series(1,6) as n;

  v_payload := jsonb_build_object(
    'category','acoustic ceiling installation',
    'requirement','Need acoustic ceiling installation and soundproof panels for my home in Pune. Please share a quotation.',
    'customer_location','Aundh, Pune, Maharashtra, India',
    'customer_name','Synthetic Fanout Buyer',
    'phone','9000000999',
    'contact_hash',repeat('a',64),
    'dedupe_key',repeat('b',64),
    'consent_at',now(),
    'consent_text','I explicitly consent to share this buyer request with relevant opted-in businesses.',
    'preferred_contact_method','phone_call'
  );

  select public.submit_urbanleads_buyer_request(v_payload) into v_result;
  if coalesce((v_result->>'success')::boolean,false) is not true then
    raise exception 'Synthetic consented buyer request was not accepted: %',v_result;
  end if;
  v_request_id := (v_result->>'request_id')::uuid;
  if v_request_id is null then raise exception 'Accepted request did not return request_id'; end if;

  select count(*),count(distinct business_id)
    into v_match_count,v_distinct_businesses
    from public.urbanleads_buyer_request_matches
   where request_id=v_request_id;
  if v_match_count <> 5 or v_distinct_businesses <> 5 then
    raise exception 'Fanout must create exactly five distinct matches, got % / %',v_match_count,v_distinct_businesses;
  end if;

  select count(*) into v_notification_count
    from public.leadpilot_notifications n
    join public.urbanleads_buyer_request_matches m on m.lead_id=n.lead_id
   where m.request_id=v_request_id and n.notification_type='new_enquiry';
  if v_notification_count <> 5 then
    raise exception 'Expected one owner notification for each of five matches, got %',v_notification_count;
  end if;

  select count(*) into v_followup_count
    from public.leadpilot_followups f
    join public.urbanleads_buyer_request_matches m on m.lead_id=f.lead_id
   where m.request_id=v_request_id and f.completed_at is null and f.due_at > now();
  if v_followup_count <> 5 then
    raise exception 'Expected one pending future follow-up for each of five matches, got %',v_followup_count;
  end if;

  -- A retry must be idempotent across match, notification and follow-up fanout.
  select public.submit_urbanleads_buyer_request(v_payload) into v_retry;
  if coalesce((v_retry->>'duplicate')::boolean,false) is not true then
    raise exception 'Identical buyer submission must be reported as duplicate: %',v_retry;
  end if;

  select count(*) into v_match_count
    from public.urbanleads_buyer_request_matches where request_id=v_request_id;
  select count(*) into v_notification_count
    from public.leadpilot_notifications n
    join public.urbanleads_buyer_request_matches m on m.lead_id=n.lead_id
   where m.request_id=v_request_id and n.notification_type='new_enquiry';
  select count(*) into v_followup_count
    from public.leadpilot_followups f
    join public.urbanleads_buyer_request_matches m on m.lead_id=f.lead_id
   where m.request_id=v_request_id;
  if v_match_count <> 5 or v_notification_count <> 5 or v_followup_count <> 5 then
    raise exception 'Duplicate retry created extra fanout: matches %, notifications %, followups %',
      v_match_count,v_notification_count,v_followup_count;
  end if;
end
$test$;

rollback;
