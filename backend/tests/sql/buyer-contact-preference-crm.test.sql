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

rollback;
