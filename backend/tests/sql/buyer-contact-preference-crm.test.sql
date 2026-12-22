begin;

do $test$
declare
  v_request_id uuid;
  v_business_id uuid;
  v_lead_id uuid;
  v_value text;
begin
  insert into public.businesses(name, business_type, niche, description, location, public_listing_enabled, buyer_requests_enabled)
  values ('Preference Test Business','Furniture','Dining tables','Home dining furniture','Baner, Pune',true,true)
  returning id into v_business_id;

  insert into public.urbanleads_buyer_requests(
    category,requirement,customer_location,customer_name,phone,contact_hash,dedupe_key,
    consent_at,consent_text,preferred_contact_method
  ) values (
    'Furniture','Need a six-seat dining table for home','Baner, Pune','Test Buyer',
    '+910000000000',repeat('c',64),repeat('d',64),now(),'Explicit test consent','no_preference'
  ) returning id into v_request_id;

  insert into public.leads(business_id,name,phone,message,source,preferred_contact_method,consent_at,consent_text)
  values(v_business_id,'Test Buyer','+910000000000','Test buyer request','UrbanLeads Buyer Request','no_preference',now(),'Explicit test consent')
  returning id into v_lead_id;

  insert into public.urbanleads_buyer_request_matches(request_id,business_id,lead_id,match_score)
  values(v_request_id,v_business_id,v_lead_id,80);

  update public.urbanleads_buyer_requests
     set preferred_contact_method='whatsapp'
   where id=v_request_id;

  select preferred_contact_method into v_value from public.leads where id=v_lead_id;
  if v_value <> 'whatsapp' then
    raise exception 'Request preference did not propagate to the matched CRM lead';
  end if;

  update public.urbanleads_buyer_requests
     set preferred_contact_method='email'
   where id=v_request_id;
  select preferred_contact_method into v_value from public.leads where id=v_lead_id;
  if v_value <> 'email' then
    raise exception 'A later buyer preference change did not propagate';
  end if;

  -- Exercise the actual background matcher: its INSERT must copy the stored channel.
  insert into public.urbanleads_buyer_requests(
    category,requirement,customer_location,customer_name,phone,contact_hash,dedupe_key,
    consent_at,consent_text,preferred_contact_method
  ) values (
    'Furniture','Need a wooden dining table for a family home','Baner, Pune','Matcher Test Buyer',
    '+910000000001',repeat('e',64),repeat('f',64),now(),'Explicit test consent','whatsapp'
  ) returning id into v_request_id;

  perform public.match_pending_urbanleads_buyer_requests(50);

  select l.preferred_contact_method into v_value
    from public.urbanleads_buyer_request_matches m
    join public.leads l on l.id=m.lead_id
   where m.request_id=v_request_id;

  if v_value <> 'whatsapp' then
    raise exception 'Pending matcher did not copy the buyer preference to the CRM lead';
  end if;

  begin
    update public.leads set preferred_contact_method='sms' where id=v_lead_id;
    raise exception 'Unsupported CRM preference unexpectedly accepted';
  exception when check_violation then
    null;
  end;

  begin
    update public.urbanleads_buyer_requests set preferred_contact_method='sms' where id=v_request_id;
    raise exception 'Unsupported request preference unexpectedly accepted';
  exception when check_violation then
    null;
  end;
end
$test$;


-- A retained request must be retried after a business explicitly opts in.
-- The same test checks notification minimization, correct follow-up ownership,
-- and idempotency across repeated matcher invocations.
do $retry_test$
declare
  v_request_id uuid;
  v_business_id uuid;
  v_other_business_id uuid;
  v_match_count integer;
  v_notification_count integer;
  v_followup_count integer;
  v_notification_message text;
begin
  insert into public.urbanleads_buyer_requests(
    category,requirement,customer_location,customer_name,phone,email,contact_hash,dedupe_key,
    consent_at,consent_text,preferred_contact_method
  ) values (
    'Industrial Laser Engraving','Need custom industrial laser engraving for metal nameplates','Kothrud, Pune','Privacy Test Buyer',
    '+919876543210','privacy-buyer@example.test',repeat('a',64),repeat('b',64),
    now(),'Explicit test consent','phone_call'
  ) returning id into v_request_id;

  -- No eligible business exists yet, so the request remains pending.
  perform public.match_pending_urbanleads_buyer_requests(50);
  select matched_business_count into v_match_count
    from public.urbanleads_buyer_requests where id=v_request_id;
  if v_match_count <> 0 then
    raise exception 'Unmatched request should remain pending before opt-in';
  end if;

  insert into public.businesses(name,business_type,niche,description,location,services,
    public_listing_enabled,buyer_requests_enabled)
  values('Retry Opt-in Engraving','Industrial Laser','Engraving','Custom industrial laser engraving for metal nameplates',
    'Kothrud, Pune',array['industrial laser engraving'],true,true)
  returning id into v_business_id;

  insert into public.businesses(name,business_type,niche,description,location,services,
    public_listing_enabled,buyer_requests_enabled)
  values('Non-opted Engraving','Industrial Laser','Engraving','Custom industrial laser engraving for metal nameplates',
    'Kothrud, Pune',array['industrial laser engraving'],true,false)
  returning id into v_other_business_id;

  perform public.match_pending_urbanleads_buyer_requests(50);
  perform public.match_pending_urbanleads_buyer_requests(50);

  select count(*) into v_match_count
    from public.urbanleads_buyer_request_matches where request_id=v_request_id;
  if v_match_count <> 1 then
    raise exception 'Pending retry or duplicate retry created an unexpected match count: %',v_match_count;
  end if;

  select count(*) into v_notification_count
    from public.leadpilot_notifications n
    join public.urbanleads_buyer_request_matches m on m.lead_id=n.lead_id
   where m.request_id=v_request_id and n.business_id=v_business_id
     and n.notification_type='new_enquiry';
  if v_notification_count <> 1 then
    raise exception 'Expected exactly one notification for the opted-in matched business';
  end if;

  select n.message into v_notification_message
    from public.leadpilot_notifications n
    join public.urbanleads_buyer_request_matches m on m.lead_id=n.lead_id
   where m.request_id=v_request_id and n.business_id=v_business_id
     and n.notification_type='new_enquiry';
  if position('+919876543210' in coalesce(v_notification_message,'')) > 0
     or position('privacy-buyer@example.test' in coalesce(v_notification_message,'')) > 0 then
    raise exception 'Notification payload exposed direct phone or email contact fields';
  end if;

  select count(*) into v_followup_count
    from public.leadpilot_followups f
    join public.urbanleads_buyer_request_matches m on m.lead_id=f.lead_id
   where m.request_id=v_request_id and f.business_id=v_business_id;
  if v_followup_count <> 1 then
    raise exception 'Expected one follow-up scoped to the matched business';
  end if;

  if exists (
    select 1 from public.leadpilot_followups f
    join public.urbanleads_buyer_request_matches m on m.lead_id=f.lead_id
    where m.request_id=v_request_id and f.business_id<>v_business_id
  ) then
    raise exception 'Follow-up was assigned to a business other than the matched owner';
  end if;

  if exists (
    select 1 from public.urbanleads_buyer_request_matches
     where request_id=v_request_id and business_id=v_other_business_id
  ) then
    raise exception 'A business without buyer-request opt-in received a match';
  end if;
end
$retry_test$;

rollback;
