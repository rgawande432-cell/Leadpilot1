-- Normalize a deliberately small set of high-confidence Indian retail/service category synonyms.
-- This improves cross-wording matches without turning broad adjacent industries into matches.
create or replace function public.urbanleads_normalize_category(p_value text)
returns text
language plpgsql
immutable
strict
set search_path = pg_catalog
as $$
declare
  v_value text := lower(p_value);
begin
  -- Air-conditioning: AC, HVAC and common service/repair phrasings.
  v_value := regexp_replace(v_value, '\m(air[ -]?conditioning([ -]?(service|repair|technician))?|air[ -]?conditioner([ -]?(service|repair))?|ac([ -]?(service|repair))?|hvac([ -]?(service|repair))?)\M', ' airconditioning ', 'gi');

  -- Mobile-phone repair and sales terminology.
  v_value := regexp_replace(v_value, '\m(smart[ -]?phone([ -]?(repair|service))?|cell[ -]?phone([ -]?(repair|service))?|mobile([ -]?(phone|repair|service))?)\M', ' mobilephone ', 'gi');

  -- Furniture product terms; interior design is intentionally not aliased.
  v_value := regexp_replace(v_value, '\m(sofa(s)?|couch(es)?|wardrobe(s)?|cupboard(s)?|furniture)\M', ' furniture ', 'gi');

  -- Construction and civil contractors; architecture/design remains separate.
  v_value := regexp_replace(v_value, '\m(construction([ -]?(service|contractor|company))?|civil[ -]?(works|contractor|construction)|building[ -]?construction([ -]?service)?|building[ -]?contractor(s)?)\M', ' construction ', 'gi');

  -- Electrical installation and electrician services.
  v_value := regexp_replace(v_value, '\m(electrician(s)?|electrical([ -]?(service|repair|work|contractor|wiring([ -]?service)?))?|electric[ -]?(work|repair|service)|wiring[ -]?service(s)?)\M', ' electrical ', 'gi');

  -- Plumbing and plumber services.
  v_value := regexp_replace(v_value, '\m(plumber(s)?|plumbing([ -]?(service|repair))?|pipe[ -]?(repair|fitting))\M', ' plumbing ', 'gi');

  -- Appliance repair: keep individual appliance categories together, not with HVAC.
  v_value := regexp_replace(v_value, '\m(appliance(s)?([ -]?(repair|service))?|refrigerator(s)?([ -]?(repair|service))?|fridge(s)?([ -]?(repair|service))?|washing[ -]?machine(s)?([ -]?(repair|service))?|microwave(s)?([ -]?(repair|service))?)\M', ' appliances ', 'gi');

  -- Motor vehicles: mechanic/auto/car repair; two-wheelers are included as vehicle repair.
  v_value := regexp_replace(v_value, '\m(automotive([ -]?(repair|service))?|automobile([ -]?(repair|service))?|auto[ -]?(repair|service)|car([ -]?(repair|service))?|mechanic(s)?|bike([ -]?(repair|service))?)\M', ' automotive ', 'gi');

  -- Clothing retail terminology; tailoring and fashion design remain distinct.
  v_value := regexp_replace(v_value, '\m(clothing|apparel|garment(s)?|readymade[ -]?garment(s)?)\M', ' clothing ', 'gi');

  -- Keep word boundaries and collapse punctuation/whitespace consistently.
  v_value := regexp_replace(v_value, '[^[:alnum:]À-ÿ]+', ' ', 'g');
  return btrim(regexp_replace(v_value, '\s+', ' ', 'g'));
end;
$$;

revoke all on function public.urbanleads_normalize_category(text) from public, anon, authenticated;
grant execute on function public.urbanleads_normalize_category(text) to service_role;

-- Replace only the category-term extraction and business text normalization in the
-- existing qualified buyer-request matcher. Consent, location, scoring, limits,
-- opted-in eligibility and no-match deletion remain unchanged.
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
  v_requirement_hits integer;
  v_min_category_hits integer;
  v_count integer := 0;
  v_lead_id uuid;
  v_terms text[];
  v_requirement_terms text[];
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

  if v_contact_hash !~ '^[0-9a-f]{64}$'
     or v_dedupe_key !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid buyer request hashes';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_contact_hash, 0));

  if exists (
    select 1 from public.urbanleads_buyer_request_attempts where dedupe_key = v_dedupe_key
  ) or exists (
    select 1 from public.urbanleads_buyer_requests where dedupe_key = v_dedupe_key
  ) then
    return jsonb_build_object('success', true, 'duplicate', true, 'matched_business_count', 0);
  end if;

  select count(*) into v_recent_requests
  from public.urbanleads_buyer_request_attempts
  where contact_hash = v_contact_hash and created_at > now() - interval '24 hours';

  if v_recent_requests >= 5 then
    return jsonb_build_object('success', false, 'rate_limited', true, 'matched_business_count', 0);
  end if;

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
    v_name, v_phone, v_email, v_contact_hash, v_dedupe_key, v_consent_at, v_consent_text
  )
  on conflict (dedupe_key) do nothing
  returning id into v_request_id;

  if v_request_id is null then
    return jsonb_build_object('success', true, 'duplicate', true, 'matched_business_count', 0);
  end if;

  v_terms := array(
    select distinct term
    from regexp_split_to_table(public.urbanleads_normalize_category(v_category), ' ') as terms(term)
    where length(term) >= 2
    limit 18
  );
  v_min_category_hits := case when cardinality(v_terms) > 1 then 2 else 1 end;

  v_requirement_terms := array(
    select distinct lower(term)
    from regexp_split_to_table(v_requirement, '[^[:alnum:]À-ÿ]+') as terms(term)
    where length(term) >= 4
      and lower(term) <> all(array[
        'need','want','looking','please','share','quotation','quote','price',
        'from','with','this','that','have','home','near','your','their',
        'for','and','the','our','some','any'
      ])
    limit 40
  );

  for v_business in
    select b.id, b.name, b.business_type, b.niche, b.description, b.location, b.services
    from public.businesses b
    where b.public_listing_enabled = true
      and b.buyer_requests_enabled = true
      and nullif(trim(coalesce(b.location,'')),'') is not null
      and public.urbanleads_location_matches(v_location, b.location)
    order by (
      select count(*) from unnest(v_terms) as category_terms(term)
      where category_terms.term = any(
        string_to_array(public.urbanleads_normalize_category(
          coalesce(b.business_type,'') || ' ' || coalesce(b.niche,'') || ' ' ||
          coalesce(b.description,'') || ' ' || array_to_string(coalesce(b.services,'{}'::text[]),' ')
        ), ' ')
      )
    ) desc,
    (
      select count(*) from unnest(v_requirement_terms) as requirement_terms(term)
      where requirement_terms.term = any(
        regexp_split_to_array(
          lower(coalesce(b.business_type,'') || ' ' || coalesce(b.niche,'') || ' ' ||
                coalesce(b.description,'') || ' ' || array_to_string(coalesce(b.services,'{}'::text[]),' ')),
          '[^[:alnum:]À-ÿ]+'
        )
      )
    ) desc,
    b.created_at asc
  loop
    select count(*) into v_category_hits
    from unnest(v_terms) as business_terms(term)
    where business_terms.term = any(
      string_to_array(public.urbanleads_normalize_category(
        coalesce(v_business.business_type,'') || ' ' ||
        coalesce(v_business.niche,'') || ' ' ||
        coalesce(v_business.description,'') || ' ' ||
        array_to_string(coalesce(v_business.services,'{}'::text[]),' ')
      ), ' ')
    );

    select count(*) into v_requirement_hits
    from unnest(v_requirement_terms) as requirement_terms(term)
    where requirement_terms.term = any(
      regexp_split_to_array(
        lower(coalesce(v_business.business_type,'') || ' ' ||
              coalesce(v_business.niche,'') || ' ' ||
              coalesce(v_business.description,'') || ' ' ||
              array_to_string(coalesce(v_business.services,'{}'::text[]),' ')),
        '[^[:alnum:]À-ÿ]+'
      )
    );

    if v_category_hits >= v_min_category_hits then
      v_match_score := least(100,
        55 + least(v_category_hits,5) * 8 + least(v_requirement_hits,5) * 3
      );

      insert into public.leads(
        business_id, name, phone, email, message, source, status, score,
        intent_level, score_breakdown, score_reasons, score_disclaimer,
        qualification_status, qualification_notes, consent_at, consent_text,
        customer_location, intent_summary
      ) values (
        v_business.id, v_name, v_phone, v_email,
        v_requirement ||
          case when p_payload->>'budget' is not null and p_payload->>'budget' <> ''
            then E'\\nBudget: ' || left(p_payload->>'budget',120) else '' end ||
          case when p_payload->>'timeline' is not null and p_payload->>'timeline' <> ''
            then E'\\nTimeline: ' || left(p_payload->>'timeline',120) else '' end,
        'UrbanLeads Buyer Request', 'New', v_score,
        case when v_score >= 70 then 'Strong buying signals' else 'Buying intent detected' end,
        jsonb_build_object(
          'buyer_request_match', v_match_score,
          'category_term_coverage', v_category_hits,
          'requirement_term_overlap', v_requirement_hits,
          'customer_submitted_requirement', true
        ),
        jsonb_build_array('Customer submitted a product/service requirement and explicitly consented to sharing'),
        'Customer-submitted request; matching score reflects category and requirement relevance, not verified purchase probability.',
        'Unreviewed', 'Customer requested a response to this requirement.',
        v_consent_at, v_consent_text, v_location,
        'Opt-in buyer request for ' || v_category || ' in ' || v_location
      ) returning id into v_lead_id;

      insert into public.urbanleads_buyer_request_matches(request_id,business_id,lead_id,match_score)
      values(v_request_id,v_business.id,v_lead_id,v_match_score);

      insert into public.leadpilot_followups(
        business_id, lead_id, lead_reference, due_at, note
      ) values (
        v_business.id, v_lead_id, v_lead_id::text,
        now() + interval '24 hours',
        'Review and respond to this customer-submitted buyer request.'
      );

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
    'success', true, 'duplicate', false,
    'request_id', v_request_id, 'matched_business_count', v_count
  );
end;
$$;

revoke all on function public.submit_urbanleads_buyer_request(jsonb) from public, anon, authenticated;
grant execute on function public.submit_urbanleads_buyer_request(jsonb) to service_role;
