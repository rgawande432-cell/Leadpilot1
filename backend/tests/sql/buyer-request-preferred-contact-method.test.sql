begin;

do $test$
declare
  v_id uuid;
  v_method text;
begin
  insert into public.urbanleads_buyer_requests (
    category, requirement, customer_location, customer_name,
    contact_hash, dedupe_key, consent_at, consent_text
  ) values (
    'Furniture', 'Need a six-seat dining table for home', 'Baner, Pune', 'Test Buyer',
    repeat('a',64), repeat('b',64), now(), 'Explicit test consent'
  )
  returning id into v_id;

  select preferred_contact_method into v_method
  from public.urbanleads_buyer_requests where id = v_id;
  if v_method <> 'no_preference' then
    raise exception 'Legacy/default preference should be no_preference, got %', v_method;
  end if;

  update public.urbanleads_buyer_requests set preferred_contact_method = 'phone_call' where id = v_id;
  update public.urbanleads_buyer_requests set preferred_contact_method = 'whatsapp' where id = v_id;
  update public.urbanleads_buyer_requests set preferred_contact_method = 'email' where id = v_id;
  update public.urbanleads_buyer_requests set preferred_contact_method = 'no_preference' where id = v_id;

  begin
    update public.urbanleads_buyer_requests
    set preferred_contact_method = 'sms'
    where id = v_id;
    raise exception 'Unsupported contact preference unexpectedly accepted';
  exception when check_violation then
    null;
  end;

  select preferred_contact_method into v_method
  from public.urbanleads_buyer_requests where id = v_id;
  if v_method <> 'no_preference' then
    raise exception 'Rejected preference update changed the stored value';
  end if;
end
$test$;

rollback;
