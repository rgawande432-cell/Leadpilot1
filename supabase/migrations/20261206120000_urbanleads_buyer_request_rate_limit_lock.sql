-- Serialize per-contact buyer-request rate-limit checks and count unmatched attempts
-- without retaining names, phone numbers, email addresses, or requirement text.
create table if not exists public.urbanleads_buyer_request_attempts (
  id uuid primary key default gen_random_uuid(),
  contact_hash text not null check (contact_hash ~ '^[0-9a-f]{64}create or replace function public.submit_urbanleads_buyer_request(p_payload jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_request_id uuid;
  v_business record;
  v_match_score integer;
  v_category_hits integer;
  v_count integer := 0;
  v_lead_id uuid;
  v_terms text[];
  v_location_terms text[];
  v_category text := trim(coalesce(p_payload->>'category',''));
  v_recent_requests integer := 0;
  v_contact_hash text := coalesce(p_payload->>'contact_hash','');
  v_dedupe_key text := coalesce(p_payload->>'dedupe_key','');
  v_location text := trim(coalesce(p_payload->>'customer_location',''));
  v_requirement text := trim(coalesce(p_payload->>'requirement',''));
  v_name text := trim(coalesce(p_payload->>'customer_name',''));
  v_phone text := nullif(trim(coalesce(p_payload->>'phone','')),'');
  v_email text := nullif(lower(trim(coalesce(p_payload->>'email',''))),'');
  v_score integer := greatest(35, least(95, coalesce((p_payload->>'intent_score')::integer, 55)));
  v_consent_at timestamptz := coalesce((p_payload->>'consent_at')::timestamptz, now());
  v_consent_text text := 'I request UrbanLeads to share my requirement and contact details with up to five relevant local businesses that have opted in to receive enquiries, so they can respond to this request.';
begin
  if v_category = '' or length(v_category) > 120 or v_location = '' or length(v_location) > 160
     or length(v_requirement) < 15 or length(v_requirement) > 2000
     or v_name = '' or length(v_name) > 100 or (v_phone is null and v_email is null) then
    raise exception 'Invalid buyer request payload';
  end if;

  -- Serialize requests sharing the same one-way contact hash. The lock is
  -- transaction-scoped and contains no raw phone/email data.
  perform pg_advisory_xact_lock(hashtextextended(v_contact_hash, 0));

  select count(*) into v_recent_requests
  from public.urbanleads_buyer_request_attempts
  where contact_hash = v_contact_hash
    and created_at > now() - interval '24 hours';
  if v_recent_requests >= 5 then
    return jsonb_build_object('success', false, 'rate_limited', true, 'matched_business_count', 0);
  end if;

  -- Count each distinct valid attempt, including requests that find no match.
  -- Only one-way hashes and a daily dedupe key are retained.
  insert into public.urbanleads_buyer_request_attempts(contact_hash, dedupe_key)
  values (v_contact_hash, v_dedupe_key)
  on conflict (dedupe_key) do nothing;
  if not found then
    return jsonb_build_object('success', true, 'duplicate', true, 'matched_business_count', 0);
  end if;

  insert into public.urbanleads_buyer_requests(
    category, requirement, customer_location, budget, timeline, customer_name,
    phone, email, contact_hash, dedupe_key, consent_at, consent_text
  ) values (
    v_category, v_requirement, v_location,
    nullif(left(trim(coalesce(p_payload->>'budget','')),120),''),
    nullif(left(trim(coalesce(p_payload->>'timeline','')),120),''),
    v_name, v_phone, v_email,
    v_contact_hash,
    v_dedupe_key,
    v_consent_at, v_consent_text
  )
  on conflict (dedupe_key) do nothing
  returning id into v_request_id;

  if v_request_id is null then
    return jsonb_build_object('success', true, 'duplicate', true, 'matched_business_count', 0);
  end if;

  v_terms := array(
    select distinct lower(term)
    from regexp_split_to_table(v_category, '[^[:alnum:]À-ÿ]+') as terms(term)
    where length(term) >= 2
    limit 18
  );

  v_location_terms := array(
    select distinct lower(term)
    from regexp_split_to_table(v_location, '[^[:alnum:]À-ÿ]+') as terms(term)
    where length(term) >= 3
  );

  for v_business in
    select b.id, b.name, b.business_type, b.niche, b.description, b.location, b.services
    from public.businesses b
    where b.public_listing_enabled = true
      and b.buyer_requests_enabled = true
      and nullif(trim(coalesce(b.location,'')),'') is not null
      and exists (
        select 1 from unnest(v_location_terms) as location_terms(term)
        where lower(b.location) like '%' || location_terms.term || '%'
      )
    order by (
      select count(*) from unnest(v_terms) as category_terms(term)
      where lower(coalesce(b.business_type,'') || ' ' || coalesce(b.niche,'') || ' ' ||
                  coalesce(b.description,'') || ' ' || array_to_string(coalesce(b.services,'{}'::text[]),' '))
            like '%' || category_terms.term || '%'
    ) desc, b.created_at asc
  loop
    select count(*) into v_category_hits
    from unnest(v_terms) as business_terms(term)
    where lower(coalesce(v_business.business_type,'') || ' ' ||
                 coalesce(v_business.niche,'') || ' ' ||
                 coalesce(v_business.description,'') || ' ' ||
                 array_to_string(coalesce(v_business.services,'{}'::text[]),' '))
          like '%' || business_terms.term || '%';

    if v_category_hits > 0 then
      v_match_score := least(100, 55 + least(v_category_hits,5) * 8 + 5);
      insert into public.leads(
        business_id, name, phone, email, message, source, status, score,
        intent_level, score_breakdown, score_reasons, score_disclaimer,
        qualification_status, qualification_notes, consent_at, consent_text,
        customer_location, intent_summary
      ) values (
        v_business.id, v_name, v_phone, v_email,
        v_requirement || case when p_payload->>'budget' is not null and p_payload->>'budget' <> '' then E'\nBudget: ' || left(p_payload->>'budget',120) else '' end ||
          case when p_payload->>'timeline' is not null and p_payload->>'timeline' <> '' then E'\nTimeline: ' || left(p_payload->>'timeline',120) else '' end,
        'UrbanLeads Buyer Request', 'New', v_score,
        case when v_score >= 70 then 'Strong buying signals' else 'Buying intent detected' end,
        jsonb_build_object('buyer_request_match', v_match_score, 'customer_submitted_requirement', true),
        jsonb_build_array('Customer submitted a product/service requirement and explicitly consented to sharing'),
        'Customer-submitted request; matching score reflects category/location relevance, not verified purchase probability.',
        'Unreviewed', 'Customer requested a response to this requirement.',
        v_consent_at, v_consent_text, v_location,
        'Opt-in buyer request for ' || v_category || ' in ' || v_location
      ) returning id into v_lead_id;

      insert into public.urbanleads_buyer_request_matches(request_id,business_id,lead_id,match_score)
      values(v_request_id,v_business.id,v_lead_id,v_match_score);
      v_count := v_count + 1;
      exit when v_count >= 5;
    end if;
  end loop;

  if v_count = 0 then
    delete from public.urbanleads_buyer_requests where id = v_request_id;
    return jsonb_build_object('success', true, 'duplicate', false, 'request_id', null, 'matched_business_count', 0);
  end if;

  update public.urbanleads_buyer_requests
    set matched_business_count = v_count
    where id = v_request_id;

  return jsonb_build_object(
    'success', true,
    'duplicate', false,
    'request_id', v_request_id,
    'matched_business_count', v_count
  );
end;
$$;


revoke all on function public.submit_urbanleads_buyer_request(jsonb) from public, anon, authenticated;
grant execute on function public.submit_urbanleads_buyer_request(jsonb) to service_role;
),
  dedupe_key text not null unique check (dedupe_key ~ '^[0-9a-f]{64}create or replace function public.submit_urbanleads_buyer_request(p_payload jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_request_id uuid;
  v_business record;
  v_match_score integer;
  v_category_hits integer;
  v_count integer := 0;
  v_lead_id uuid;
  v_terms text[];
  v_location_terms text[];
  v_category text := trim(coalesce(p_payload->>'category',''));
  v_recent_requests integer := 0;
  v_contact_hash text := coalesce(p_payload->>'contact_hash','');
  v_location text := trim(coalesce(p_payload->>'customer_location',''));
  v_requirement text := trim(coalesce(p_payload->>'requirement',''));
  v_name text := trim(coalesce(p_payload->>'customer_name',''));
  v_phone text := nullif(trim(coalesce(p_payload->>'phone','')),'');
  v_email text := nullif(lower(trim(coalesce(p_payload->>'email',''))),'');
  v_score integer := greatest(35, least(95, coalesce((p_payload->>'intent_score')::integer, 55)));
  v_consent_at timestamptz := coalesce((p_payload->>'consent_at')::timestamptz, now());
  v_consent_text text := 'I request UrbanLeads to share my requirement and contact details with up to five relevant local businesses that have opted in to receive enquiries, so they can respond to this request.';
begin
  if v_category = '' or length(v_category) > 120 or v_location = '' or length(v_location) > 160
     or length(v_requirement) < 15 or length(v_requirement) > 2000
     or v_name = '' or length(v_name) > 100 or (v_phone is null and v_email is null) then
    raise exception 'Invalid buyer request payload';
  end if;

  -- Serialize requests sharing the same one-way contact hash. The lock is
  -- transaction-scoped and contains no raw phone/email data.
  perform pg_advisory_xact_lock(hashtextextended(v_contact_hash, 0));

  select count(*) into v_recent_requests
  from public.urbanleads_buyer_requests
  where contact_hash = v_contact_hash
    and created_at > now() - interval '24 hours';
  if v_recent_requests >= 5 then
    return jsonb_build_object('success', false, 'rate_limited', true, 'matched_business_count', 0);
  end if;

  insert into public.urbanleads_buyer_requests(
    category, requirement, customer_location, budget, timeline, customer_name,
    phone, email, contact_hash, dedupe_key, consent_at, consent_text
  ) values (
    v_category, v_requirement, v_location,
    nullif(left(trim(coalesce(p_payload->>'budget','')),120),''),
    nullif(left(trim(coalesce(p_payload->>'timeline','')),120),''),
    v_name, v_phone, v_email,
    coalesce(p_payload->>'contact_hash',''),
    coalesce(p_payload->>'dedupe_key',''),
    v_consent_at, v_consent_text
  )
  on conflict (dedupe_key) do nothing
  returning id into v_request_id;

  if v_request_id is null then
    return jsonb_build_object('success', true, 'duplicate', true, 'matched_business_count', 0);
  end if;

  v_terms := array(
    select distinct lower(term)
    from regexp_split_to_table(v_category, '[^[:alnum:]À-ÿ]+') as terms(term)
    where length(term) >= 2
    limit 18
  );

  v_location_terms := array(
    select distinct lower(term)
    from regexp_split_to_table(v_location, '[^[:alnum:]À-ÿ]+') as terms(term)
    where length(term) >= 3
  );

  for v_business in
    select b.id, b.name, b.business_type, b.niche, b.description, b.location, b.services
    from public.businesses b
    where b.public_listing_enabled = true
      and b.buyer_requests_enabled = true
      and nullif(trim(coalesce(b.location,'')),'') is not null
      and exists (
        select 1 from unnest(v_location_terms) as location_terms(term)
        where lower(b.location) like '%' || location_terms.term || '%'
      )
    order by (
      select count(*) from unnest(v_terms) as category_terms(term)
      where lower(coalesce(b.business_type,'') || ' ' || coalesce(b.niche,'') || ' ' ||
                  coalesce(b.description,'') || ' ' || array_to_string(coalesce(b.services,'{}'::text[]),' '))
            like '%' || category_terms.term || '%'
    ) desc, b.created_at asc
  loop
    select count(*) into v_category_hits
    from unnest(v_terms) as business_terms(term)
    where lower(coalesce(v_business.business_type,'') || ' ' ||
                 coalesce(v_business.niche,'') || ' ' ||
                 coalesce(v_business.description,'') || ' ' ||
                 array_to_string(coalesce(v_business.services,'{}'::text[]),' '))
          like '%' || business_terms.term || '%';

    if v_category_hits > 0 then
      v_match_score := least(100, 55 + least(v_category_hits,5) * 8 + 5);
      insert into public.leads(
        business_id, name, phone, email, message, source, status, score,
        intent_level, score_breakdown, score_reasons, score_disclaimer,
        qualification_status, qualification_notes, consent_at, consent_text,
        customer_location, intent_summary
      ) values (
        v_business.id, v_name, v_phone, v_email,
        v_requirement || case when p_payload->>'budget' is not null and p_payload->>'budget' <> '' then E'\nBudget: ' || left(p_payload->>'budget',120) else '' end ||
          case when p_payload->>'timeline' is not null and p_payload->>'timeline' <> '' then E'\nTimeline: ' || left(p_payload->>'timeline',120) else '' end,
        'UrbanLeads Buyer Request', 'New', v_score,
        case when v_score >= 70 then 'Strong buying signals' else 'Buying intent detected' end,
        jsonb_build_object('buyer_request_match', v_match_score, 'customer_submitted_requirement', true),
        jsonb_build_array('Customer submitted a product/service requirement and explicitly consented to sharing'),
        'Customer-submitted request; matching score reflects category/location relevance, not verified purchase probability.',
        'Unreviewed', 'Customer requested a response to this requirement.',
        v_consent_at, v_consent_text, v_location,
        'Opt-in buyer request for ' || v_category || ' in ' || v_location
      ) returning id into v_lead_id;

      insert into public.urbanleads_buyer_request_matches(request_id,business_id,lead_id,match_score)
      values(v_request_id,v_business.id,v_lead_id,v_match_score);
      v_count := v_count + 1;
      exit when v_count >= 5;
    end if;
  end loop;

  if v_count = 0 then
    delete from public.urbanleads_buyer_requests where id = v_request_id;
    return jsonb_build_object('success', true, 'duplicate', false, 'request_id', null, 'matched_business_count', 0);
  end if;

  update public.urbanleads_buyer_requests
    set matched_business_count = v_count
    where id = v_request_id;

  return jsonb_build_object(
    'success', true,
    'duplicate', false,
    'request_id', v_request_id,
    'matched_business_count', v_count
  );
end;
$$;


revoke all on function public.submit_urbanleads_buyer_request(jsonb) from public, anon, authenticated;
grant execute on function public.submit_urbanleads_buyer_request(jsonb) to service_role;
),
  created_at timestamptz not null default now()
);

alter table public.urbanleads_buyer_request_attempts enable row level security;
revoke all on public.urbanleads_buyer_request_attempts from public, anon, authenticated;
grant all on public.urbanleads_buyer_request_attempts to service_role;
create index if not exists urbanleads_buyer_request_attempts_contact_created_idx
  on public.urbanleads_buyer_request_attempts(contact_hash, created_at desc);

-- Backfill prior successful/matched requests so the existing 24-hour limit
-- remains continuous across rollout. No raw contact fields are copied.
insert into public.urbanleads_buyer_request_attempts(contact_hash, dedupe_key, created_at)
select contact_hash, dedupe_key, created_at
from public.urbanleads_buyer_requests
where contact_hash ~ '^[0-9a-f]{64}create or replace function public.submit_urbanleads_buyer_request(p_payload jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_request_id uuid;
  v_business record;
  v_match_score integer;
  v_category_hits integer;
  v_count integer := 0;
  v_lead_id uuid;
  v_terms text[];
  v_location_terms text[];
  v_category text := trim(coalesce(p_payload->>'category',''));
  v_recent_requests integer := 0;
  v_contact_hash text := coalesce(p_payload->>'contact_hash','');
  v_location text := trim(coalesce(p_payload->>'customer_location',''));
  v_requirement text := trim(coalesce(p_payload->>'requirement',''));
  v_name text := trim(coalesce(p_payload->>'customer_name',''));
  v_phone text := nullif(trim(coalesce(p_payload->>'phone','')),'');
  v_email text := nullif(lower(trim(coalesce(p_payload->>'email',''))),'');
  v_score integer := greatest(35, least(95, coalesce((p_payload->>'intent_score')::integer, 55)));
  v_consent_at timestamptz := coalesce((p_payload->>'consent_at')::timestamptz, now());
  v_consent_text text := 'I request UrbanLeads to share my requirement and contact details with up to five relevant local businesses that have opted in to receive enquiries, so they can respond to this request.';
begin
  if v_category = '' or length(v_category) > 120 or v_location = '' or length(v_location) > 160
     or length(v_requirement) < 15 or length(v_requirement) > 2000
     or v_name = '' or length(v_name) > 100 or (v_phone is null and v_email is null) then
    raise exception 'Invalid buyer request payload';
  end if;

  -- Serialize requests sharing the same one-way contact hash. The lock is
  -- transaction-scoped and contains no raw phone/email data.
  perform pg_advisory_xact_lock(hashtextextended(v_contact_hash, 0));

  select count(*) into v_recent_requests
  from public.urbanleads_buyer_requests
  where contact_hash = v_contact_hash
    and created_at > now() - interval '24 hours';
  if v_recent_requests >= 5 then
    return jsonb_build_object('success', false, 'rate_limited', true, 'matched_business_count', 0);
  end if;

  insert into public.urbanleads_buyer_requests(
    category, requirement, customer_location, budget, timeline, customer_name,
    phone, email, contact_hash, dedupe_key, consent_at, consent_text
  ) values (
    v_category, v_requirement, v_location,
    nullif(left(trim(coalesce(p_payload->>'budget','')),120),''),
    nullif(left(trim(coalesce(p_payload->>'timeline','')),120),''),
    v_name, v_phone, v_email,
    coalesce(p_payload->>'contact_hash',''),
    coalesce(p_payload->>'dedupe_key',''),
    v_consent_at, v_consent_text
  )
  on conflict (dedupe_key) do nothing
  returning id into v_request_id;

  if v_request_id is null then
    return jsonb_build_object('success', true, 'duplicate', true, 'matched_business_count', 0);
  end if;

  v_terms := array(
    select distinct lower(term)
    from regexp_split_to_table(v_category, '[^[:alnum:]À-ÿ]+') as terms(term)
    where length(term) >= 2
    limit 18
  );

  v_location_terms := array(
    select distinct lower(term)
    from regexp_split_to_table(v_location, '[^[:alnum:]À-ÿ]+') as terms(term)
    where length(term) >= 3
  );

  for v_business in
    select b.id, b.name, b.business_type, b.niche, b.description, b.location, b.services
    from public.businesses b
    where b.public_listing_enabled = true
      and b.buyer_requests_enabled = true
      and nullif(trim(coalesce(b.location,'')),'') is not null
      and exists (
        select 1 from unnest(v_location_terms) as location_terms(term)
        where lower(b.location) like '%' || location_terms.term || '%'
      )
    order by (
      select count(*) from unnest(v_terms) as category_terms(term)
      where lower(coalesce(b.business_type,'') || ' ' || coalesce(b.niche,'') || ' ' ||
                  coalesce(b.description,'') || ' ' || array_to_string(coalesce(b.services,'{}'::text[]),' '))
            like '%' || category_terms.term || '%'
    ) desc, b.created_at asc
  loop
    select count(*) into v_category_hits
    from unnest(v_terms) as business_terms(term)
    where lower(coalesce(v_business.business_type,'') || ' ' ||
                 coalesce(v_business.niche,'') || ' ' ||
                 coalesce(v_business.description,'') || ' ' ||
                 array_to_string(coalesce(v_business.services,'{}'::text[]),' '))
          like '%' || business_terms.term || '%';

    if v_category_hits > 0 then
      v_match_score := least(100, 55 + least(v_category_hits,5) * 8 + 5);
      insert into public.leads(
        business_id, name, phone, email, message, source, status, score,
        intent_level, score_breakdown, score_reasons, score_disclaimer,
        qualification_status, qualification_notes, consent_at, consent_text,
        customer_location, intent_summary
      ) values (
        v_business.id, v_name, v_phone, v_email,
        v_requirement || case when p_payload->>'budget' is not null and p_payload->>'budget' <> '' then E'\nBudget: ' || left(p_payload->>'budget',120) else '' end ||
          case when p_payload->>'timeline' is not null and p_payload->>'timeline' <> '' then E'\nTimeline: ' || left(p_payload->>'timeline',120) else '' end,
        'UrbanLeads Buyer Request', 'New', v_score,
        case when v_score >= 70 then 'Strong buying signals' else 'Buying intent detected' end,
        jsonb_build_object('buyer_request_match', v_match_score, 'customer_submitted_requirement', true),
        jsonb_build_array('Customer submitted a product/service requirement and explicitly consented to sharing'),
        'Customer-submitted request; matching score reflects category/location relevance, not verified purchase probability.',
        'Unreviewed', 'Customer requested a response to this requirement.',
        v_consent_at, v_consent_text, v_location,
        'Opt-in buyer request for ' || v_category || ' in ' || v_location
      ) returning id into v_lead_id;

      insert into public.urbanleads_buyer_request_matches(request_id,business_id,lead_id,match_score)
      values(v_request_id,v_business.id,v_lead_id,v_match_score);
      v_count := v_count + 1;
      exit when v_count >= 5;
    end if;
  end loop;

  if v_count = 0 then
    delete from public.urbanleads_buyer_requests where id = v_request_id;
    return jsonb_build_object('success', true, 'duplicate', false, 'request_id', null, 'matched_business_count', 0);
  end if;

  update public.urbanleads_buyer_requests
    set matched_business_count = v_count
    where id = v_request_id;

  return jsonb_build_object(
    'success', true,
    'duplicate', false,
    'request_id', v_request_id,
    'matched_business_count', v_count
  );
end;
$$;


revoke all on function public.submit_urbanleads_buyer_request(jsonb) from public, anon, authenticated;
grant execute on function public.submit_urbanleads_buyer_request(jsonb) to service_role;

  and dedupe_key ~ '^[0-9a-f]{64}create or replace function public.submit_urbanleads_buyer_request(p_payload jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_request_id uuid;
  v_business record;
  v_match_score integer;
  v_category_hits integer;
  v_count integer := 0;
  v_lead_id uuid;
  v_terms text[];
  v_location_terms text[];
  v_category text := trim(coalesce(p_payload->>'category',''));
  v_recent_requests integer := 0;
  v_contact_hash text := coalesce(p_payload->>'contact_hash','');
  v_location text := trim(coalesce(p_payload->>'customer_location',''));
  v_requirement text := trim(coalesce(p_payload->>'requirement',''));
  v_name text := trim(coalesce(p_payload->>'customer_name',''));
  v_phone text := nullif(trim(coalesce(p_payload->>'phone','')),'');
  v_email text := nullif(lower(trim(coalesce(p_payload->>'email',''))),'');
  v_score integer := greatest(35, least(95, coalesce((p_payload->>'intent_score')::integer, 55)));
  v_consent_at timestamptz := coalesce((p_payload->>'consent_at')::timestamptz, now());
  v_consent_text text := 'I request UrbanLeads to share my requirement and contact details with up to five relevant local businesses that have opted in to receive enquiries, so they can respond to this request.';
begin
  if v_category = '' or length(v_category) > 120 or v_location = '' or length(v_location) > 160
     or length(v_requirement) < 15 or length(v_requirement) > 2000
     or v_name = '' or length(v_name) > 100 or (v_phone is null and v_email is null) then
    raise exception 'Invalid buyer request payload';
  end if;

  -- Serialize requests sharing the same one-way contact hash. The lock is
  -- transaction-scoped and contains no raw phone/email data.
  perform pg_advisory_xact_lock(hashtextextended(v_contact_hash, 0));

  select count(*) into v_recent_requests
  from public.urbanleads_buyer_requests
  where contact_hash = v_contact_hash
    and created_at > now() - interval '24 hours';
  if v_recent_requests >= 5 then
    return jsonb_build_object('success', false, 'rate_limited', true, 'matched_business_count', 0);
  end if;

  insert into public.urbanleads_buyer_requests(
    category, requirement, customer_location, budget, timeline, customer_name,
    phone, email, contact_hash, dedupe_key, consent_at, consent_text
  ) values (
    v_category, v_requirement, v_location,
    nullif(left(trim(coalesce(p_payload->>'budget','')),120),''),
    nullif(left(trim(coalesce(p_payload->>'timeline','')),120),''),
    v_name, v_phone, v_email,
    coalesce(p_payload->>'contact_hash',''),
    coalesce(p_payload->>'dedupe_key',''),
    v_consent_at, v_consent_text
  )
  on conflict (dedupe_key) do nothing
  returning id into v_request_id;

  if v_request_id is null then
    return jsonb_build_object('success', true, 'duplicate', true, 'matched_business_count', 0);
  end if;

  v_terms := array(
    select distinct lower(term)
    from regexp_split_to_table(v_category, '[^[:alnum:]À-ÿ]+') as terms(term)
    where length(term) >= 2
    limit 18
  );

  v_location_terms := array(
    select distinct lower(term)
    from regexp_split_to_table(v_location, '[^[:alnum:]À-ÿ]+') as terms(term)
    where length(term) >= 3
  );

  for v_business in
    select b.id, b.name, b.business_type, b.niche, b.description, b.location, b.services
    from public.businesses b
    where b.public_listing_enabled = true
      and b.buyer_requests_enabled = true
      and nullif(trim(coalesce(b.location,'')),'') is not null
      and exists (
        select 1 from unnest(v_location_terms) as location_terms(term)
        where lower(b.location) like '%' || location_terms.term || '%'
      )
    order by (
      select count(*) from unnest(v_terms) as category_terms(term)
      where lower(coalesce(b.business_type,'') || ' ' || coalesce(b.niche,'') || ' ' ||
                  coalesce(b.description,'') || ' ' || array_to_string(coalesce(b.services,'{}'::text[]),' '))
            like '%' || category_terms.term || '%'
    ) desc, b.created_at asc
  loop
    select count(*) into v_category_hits
    from unnest(v_terms) as business_terms(term)
    where lower(coalesce(v_business.business_type,'') || ' ' ||
                 coalesce(v_business.niche,'') || ' ' ||
                 coalesce(v_business.description,'') || ' ' ||
                 array_to_string(coalesce(v_business.services,'{}'::text[]),' '))
          like '%' || business_terms.term || '%';

    if v_category_hits > 0 then
      v_match_score := least(100, 55 + least(v_category_hits,5) * 8 + 5);
      insert into public.leads(
        business_id, name, phone, email, message, source, status, score,
        intent_level, score_breakdown, score_reasons, score_disclaimer,
        qualification_status, qualification_notes, consent_at, consent_text,
        customer_location, intent_summary
      ) values (
        v_business.id, v_name, v_phone, v_email,
        v_requirement || case when p_payload->>'budget' is not null and p_payload->>'budget' <> '' then E'\nBudget: ' || left(p_payload->>'budget',120) else '' end ||
          case when p_payload->>'timeline' is not null and p_payload->>'timeline' <> '' then E'\nTimeline: ' || left(p_payload->>'timeline',120) else '' end,
        'UrbanLeads Buyer Request', 'New', v_score,
        case when v_score >= 70 then 'Strong buying signals' else 'Buying intent detected' end,
        jsonb_build_object('buyer_request_match', v_match_score, 'customer_submitted_requirement', true),
        jsonb_build_array('Customer submitted a product/service requirement and explicitly consented to sharing'),
        'Customer-submitted request; matching score reflects category/location relevance, not verified purchase probability.',
        'Unreviewed', 'Customer requested a response to this requirement.',
        v_consent_at, v_consent_text, v_location,
        'Opt-in buyer request for ' || v_category || ' in ' || v_location
      ) returning id into v_lead_id;

      insert into public.urbanleads_buyer_request_matches(request_id,business_id,lead_id,match_score)
      values(v_request_id,v_business.id,v_lead_id,v_match_score);
      v_count := v_count + 1;
      exit when v_count >= 5;
    end if;
  end loop;

  if v_count = 0 then
    delete from public.urbanleads_buyer_requests where id = v_request_id;
    return jsonb_build_object('success', true, 'duplicate', false, 'request_id', null, 'matched_business_count', 0);
  end if;

  update public.urbanleads_buyer_requests
    set matched_business_count = v_count
    where id = v_request_id;

  return jsonb_build_object(
    'success', true,
    'duplicate', false,
    'request_id', v_request_id,
    'matched_business_count', v_count
  );
end;
$$;


revoke all on function public.submit_urbanleads_buyer_request(jsonb) from public, anon, authenticated;
grant execute on function public.submit_urbanleads_buyer_request(jsonb) to service_role;

on conflict (dedupe_key) do nothing;

-- RPC replacement is branch-only until explicitly approved and deployed.
create or replace function public.submit_urbanleads_buyer_request(p_payload jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_request_id uuid;
  v_business record;
  v_match_score integer;
  v_category_hits integer;
  v_count integer := 0;
  v_lead_id uuid;
  v_terms text[];
  v_location_terms text[];
  v_category text := trim(coalesce(p_payload->>'category',''));
  v_recent_requests integer := 0;
  v_contact_hash text := coalesce(p_payload->>'contact_hash','');
  v_location text := trim(coalesce(p_payload->>'customer_location',''));
  v_requirement text := trim(coalesce(p_payload->>'requirement',''));
  v_name text := trim(coalesce(p_payload->>'customer_name',''));
  v_phone text := nullif(trim(coalesce(p_payload->>'phone','')),'');
  v_email text := nullif(lower(trim(coalesce(p_payload->>'email',''))),'');
  v_score integer := greatest(35, least(95, coalesce((p_payload->>'intent_score')::integer, 55)));
  v_consent_at timestamptz := coalesce((p_payload->>'consent_at')::timestamptz, now());
  v_consent_text text := 'I request UrbanLeads to share my requirement and contact details with up to five relevant local businesses that have opted in to receive enquiries, so they can respond to this request.';
begin
  if v_category = '' or length(v_category) > 120 or v_location = '' or length(v_location) > 160
     or length(v_requirement) < 15 or length(v_requirement) > 2000
     or v_name = '' or length(v_name) > 100 or (v_phone is null and v_email is null) then
    raise exception 'Invalid buyer request payload';
  end if;

  -- Serialize requests sharing the same one-way contact hash. The lock is
  -- transaction-scoped and contains no raw phone/email data.
  perform pg_advisory_xact_lock(hashtextextended(v_contact_hash, 0));

  select count(*) into v_recent_requests
  from public.urbanleads_buyer_requests
  where contact_hash = v_contact_hash
    and created_at > now() - interval '24 hours';
  if v_recent_requests >= 5 then
    return jsonb_build_object('success', false, 'rate_limited', true, 'matched_business_count', 0);
  end if;

  insert into public.urbanleads_buyer_requests(
    category, requirement, customer_location, budget, timeline, customer_name,
    phone, email, contact_hash, dedupe_key, consent_at, consent_text
  ) values (
    v_category, v_requirement, v_location,
    nullif(left(trim(coalesce(p_payload->>'budget','')),120),''),
    nullif(left(trim(coalesce(p_payload->>'timeline','')),120),''),
    v_name, v_phone, v_email,
    coalesce(p_payload->>'contact_hash',''),
    coalesce(p_payload->>'dedupe_key',''),
    v_consent_at, v_consent_text
  )
  on conflict (dedupe_key) do nothing
  returning id into v_request_id;

  if v_request_id is null then
    return jsonb_build_object('success', true, 'duplicate', true, 'matched_business_count', 0);
  end if;

  v_terms := array(
    select distinct lower(term)
    from regexp_split_to_table(v_category, '[^[:alnum:]À-ÿ]+') as terms(term)
    where length(term) >= 2
    limit 18
  );

  v_location_terms := array(
    select distinct lower(term)
    from regexp_split_to_table(v_location, '[^[:alnum:]À-ÿ]+') as terms(term)
    where length(term) >= 3
  );

  for v_business in
    select b.id, b.name, b.business_type, b.niche, b.description, b.location, b.services
    from public.businesses b
    where b.public_listing_enabled = true
      and b.buyer_requests_enabled = true
      and nullif(trim(coalesce(b.location,'')),'') is not null
      and exists (
        select 1 from unnest(v_location_terms) as location_terms(term)
        where lower(b.location) like '%' || location_terms.term || '%'
      )
    order by (
      select count(*) from unnest(v_terms) as category_terms(term)
      where lower(coalesce(b.business_type,'') || ' ' || coalesce(b.niche,'') || ' ' ||
                  coalesce(b.description,'') || ' ' || array_to_string(coalesce(b.services,'{}'::text[]),' '))
            like '%' || category_terms.term || '%'
    ) desc, b.created_at asc
  loop
    select count(*) into v_category_hits
    from unnest(v_terms) as business_terms(term)
    where lower(coalesce(v_business.business_type,'') || ' ' ||
                 coalesce(v_business.niche,'') || ' ' ||
                 coalesce(v_business.description,'') || ' ' ||
                 array_to_string(coalesce(v_business.services,'{}'::text[]),' '))
          like '%' || business_terms.term || '%';

    if v_category_hits > 0 then
      v_match_score := least(100, 55 + least(v_category_hits,5) * 8 + 5);
      insert into public.leads(
        business_id, name, phone, email, message, source, status, score,
        intent_level, score_breakdown, score_reasons, score_disclaimer,
        qualification_status, qualification_notes, consent_at, consent_text,
        customer_location, intent_summary
      ) values (
        v_business.id, v_name, v_phone, v_email,
        v_requirement || case when p_payload->>'budget' is not null and p_payload->>'budget' <> '' then E'\nBudget: ' || left(p_payload->>'budget',120) else '' end ||
          case when p_payload->>'timeline' is not null and p_payload->>'timeline' <> '' then E'\nTimeline: ' || left(p_payload->>'timeline',120) else '' end,
        'UrbanLeads Buyer Request', 'New', v_score,
        case when v_score >= 70 then 'Strong buying signals' else 'Buying intent detected' end,
        jsonb_build_object('buyer_request_match', v_match_score, 'customer_submitted_requirement', true),
        jsonb_build_array('Customer submitted a product/service requirement and explicitly consented to sharing'),
        'Customer-submitted request; matching score reflects category/location relevance, not verified purchase probability.',
        'Unreviewed', 'Customer requested a response to this requirement.',
        v_consent_at, v_consent_text, v_location,
        'Opt-in buyer request for ' || v_category || ' in ' || v_location
      ) returning id into v_lead_id;

      insert into public.urbanleads_buyer_request_matches(request_id,business_id,lead_id,match_score)
      values(v_request_id,v_business.id,v_lead_id,v_match_score);
      v_count := v_count + 1;
      exit when v_count >= 5;
    end if;
  end loop;

  if v_count = 0 then
    delete from public.urbanleads_buyer_requests where id = v_request_id;
    return jsonb_build_object('success', true, 'duplicate', false, 'request_id', null, 'matched_business_count', 0);
  end if;

  update public.urbanleads_buyer_requests
    set matched_business_count = v_count
    where id = v_request_id;

  return jsonb_build_object(
    'success', true,
    'duplicate', false,
    'request_id', v_request_id,
    'matched_business_count', v_count
  );
end;
$$;


revoke all on function public.submit_urbanleads_buyer_request(jsonb) from public, anon, authenticated;
grant execute on function public.submit_urbanleads_buyer_request(jsonb) to service_role;
