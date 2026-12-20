-- Buyer-request matching locality and specialization precision.

-- Locality is not evidence of product/service relevance.
CREATE OR REPLACE FUNCTION public.urbanleads_buyer_request_requirement_terms(
  p_requirement text, p_location text
) RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $function$
  SELECT coalesce(array(
    SELECT term FROM unnest(public.urbanleads_buyer_request_terms(
      regexp_replace(coalesce(p_requirement,''), '[[:punct:]]', ' ', 'g'), 4, 40,
      ARRAY['need','want','looking','please','share','quotation','quote','price',
        'from','with','this','that','have','home','near','your','their',
        'for','and','the','our','some','any']
    )) AS terms(term)
    WHERE NOT (term = ANY(public.urbanleads_buyer_request_terms(
      regexp_replace(coalesce(p_location,''), '[[:punct:]]', ' ', 'g'), 2, 30
    )))
  ), '{}'::text[]);
$function$;

-- If the buyer names a specialist subtype, require that subtype in the opted-in
-- business profile; generic category overlap alone is insufficient.
CREATE OR REPLACE FUNCTION public.urbanleads_buyer_request_specialization_matches(
  p_category text, p_requirement text, p_business_profile text
) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $function$
  WITH buyer_terms AS (
    SELECT public.urbanleads_buyer_request_terms(
      coalesce(p_category,'') || ' ' || coalesce(p_requirement,''), 2, 100
    ) AS terms
  ), business_terms AS (
    SELECT public.urbanleads_buyer_request_terms(coalesce(p_business_profile,''), 2, 100) AS terms
  ), specialist_terms(term) AS (
    VALUES ('commercial'),('residential'),('industrial'),('office'),
      ('retail'),('renovation'),('repair'),('plumbing'),('painting'),
      ('interior'),('exterior'),('modular'),('warehouse'),('institutional')
  )
  SELECT NOT EXISTS (
    SELECT 1 FROM specialist_terms s, buyer_terms b, business_terms p
    WHERE s.term = ANY(b.terms) AND NOT (s.term = ANY(p.terms))
  );
$function$;


CREATE OR REPLACE FUNCTION public.submit_urbanleads_buyer_request(p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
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
    select r.id, coalesce((
      select count(*) from public.urbanleads_buyer_request_matches m where m.request_id = r.id
    ), 0)::integer
    into v_request_id, v_count
    from public.urbanleads_buyer_requests r
    where r.dedupe_key = v_dedupe_key
    limit 1;
    return jsonb_build_object(
      'success', true,
      'duplicate', true,
      'request_id', v_request_id,
      'matched_business_count', coalesce(v_count, 0),
      'pending_match', v_request_id is not null and coalesce(v_count, 0) < 5
    );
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

  v_terms := public.urbanleads_buyer_request_terms(v_category, 2, 18);
  v_min_category_hits := case when cardinality(v_terms) > 1 then 2 else 1 end;
  v_requirement_terms := public.urbanleads_buyer_request_requirement_terms(v_requirement, v_location);

  for v_business in
    select b.id, b.name, b.business_type, b.niche, b.description, b.location, b.services
    from public.businesses b
    where b.public_listing_enabled = true
      and b.buyer_requests_enabled = true
      and nullif(trim(coalesce(b.location,'')),'') is not null
      and public.urbanleads_location_matches(v_location, b.location)
    order by (
      select count(*) from unnest(v_terms) as category_terms(term)
      where category_terms.term = any(public.urbanleads_buyer_request_terms(
        coalesce(b.business_type,'') || ' ' || coalesce(b.niche,'') || ' ' ||
        coalesce(b.description,'') || ' ' || array_to_string(coalesce(b.services,'{}'::text[]),' '), 2, 100
      ))
    ) desc,
    (
      select count(*) from unnest(v_requirement_terms) as requirement_terms(term)
      where requirement_terms.term = any(public.urbanleads_buyer_request_terms(
        coalesce(b.business_type,'') || ' ' || coalesce(b.niche,'') || ' ' ||
        coalesce(b.description,'') || ' ' || array_to_string(coalesce(b.services,'{}'::text[]),' '), 2, 100
      ))
    ) desc,
    b.created_at asc
  loop
    select count(*) into v_category_hits
    from unnest(v_terms) as business_terms(term)
    where business_terms.term = any(public.urbanleads_buyer_request_terms(
      coalesce(v_business.business_type,'') || ' ' || coalesce(v_business.niche,'') || ' ' ||
      coalesce(v_business.description,'') || ' ' ||
      array_to_string(coalesce(v_business.services,'{}'::text[]),' '), 2, 100
    ));

    select count(*) into v_requirement_hits
    from unnest(v_requirement_terms) as requirement_terms(term)
    where requirement_terms.term = any(public.urbanleads_buyer_request_terms(
      coalesce(v_business.business_type,'') || ' ' || coalesce(v_business.niche,'') || ' ' ||
      coalesce(v_business.description,'') || ' ' ||
      array_to_string(coalesce(v_business.services,'{}'::text[]),' '), 2, 100
    ));

    if v_category_hits >= v_min_category_hits
       and public.urbanleads_buyer_request_specialization_matches(v_category, v_requirement,
         coalesce(v_business.business_type,'') || ' ' || coalesce(v_business.niche,'') || ' ' ||
         coalesce(v_business.description,'') || ' ' || array_to_string(coalesce(v_business.services,'{}'::text[]),' ')) then
      v_match_score := least(100, 55 + least(v_category_hits,5) * 8 + least(v_requirement_hits,5) * 3);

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
        jsonb_build_object('buyer_request_match', v_match_score,
          'category_term_coverage', v_category_hits,
          'requirement_term_overlap', v_requirement_hits,
          'customer_submitted_requirement', true),
        jsonb_build_array('Customer submitted a product/service requirement and explicitly consented to sharing'),
        'Customer-submitted request; matching score reflects category and requirement relevance, not verified purchase probability.',
        'Unreviewed', 'Customer requested a response to this requirement.',
        v_consent_at, v_consent_text, v_location,
        'Opt-in buyer request for ' || v_category || ' in ' || v_location
      ) returning id into v_lead_id;

      insert into public.urbanleads_buyer_request_matches(request_id,business_id,lead_id,match_score)
      values(v_request_id,v_business.id,v_lead_id,v_match_score);

      insert into public.leadpilot_followups(business_id, lead_id, lead_reference, due_at, note)
      values(v_business.id, v_lead_id, v_lead_id::text, now() + interval '24 hours',
        'Review and respond to this customer-submitted buyer request.');

      v_count := v_count + 1;
      exit when v_count >= 5;
    end if;
  end loop;

  if v_count = 0 then
    update public.urbanleads_buyer_requests set matched_business_count = 0 where id = v_request_id;
    return jsonb_build_object('success', true, 'duplicate', false, 'request_id', v_request_id, 'matched_business_count', 0, 'pending_match', true);
  end if;

  update public.urbanleads_buyer_requests
    set matched_business_count = v_count
    where id = v_request_id;

  return jsonb_build_object('success', true, 'duplicate', false,
    'request_id', v_request_id, 'matched_business_count', v_count);
end
$function$
;

CREATE OR REPLACE FUNCTION public.match_pending_urbanleads_buyer_requests(p_batch_size integer DEFAULT 50)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_request record;
  v_business record;
  v_terms text[];
  v_requirement_terms text[];
  v_min_category_hits integer;
  v_category_hits integer;
  v_requirement_hits integer;
  v_match_score integer;
  v_lead_id uuid;
  v_added integer;
  v_requests integer := 0;
  v_total_matches integer := 0;
BEGIN
  FOR v_request IN
    SELECT r.*
    FROM public.urbanleads_buyer_requests r
    WHERE r.consent_at IS NOT NULL
      AND r.consent_text IS NOT NULL
      AND r.matched_business_count < 5
    ORDER BY r.created_at
    FOR UPDATE SKIP LOCKED
    LIMIT greatest(1, least(coalesce(p_batch_size, 50), 200))
  LOOP
    v_requests := v_requests + 1;
    PERFORM pg_advisory_xact_lock(hashtextextended(v_request.id::text, 1));

    v_terms := public.urbanleads_buyer_request_terms(v_request.category, 2, 18);
    v_min_category_hits := CASE WHEN cardinality(v_terms) > 1 THEN 2 ELSE 1 END;
    v_requirement_terms := public.urbanleads_buyer_request_requirement_terms(v_request.requirement, v_request.customer_location);

    SELECT count(*) INTO v_added
    FROM public.urbanleads_buyer_request_matches m
    WHERE m.request_id = v_request.id;

    FOR v_business IN
      SELECT b.id, b.name, b.business_type, b.niche, b.description, b.location, b.services
      FROM public.businesses b
      WHERE b.public_listing_enabled = true
        AND b.buyer_requests_enabled = true
        AND nullif(trim(coalesce(b.location,'')),'') IS NOT NULL
        AND public.urbanleads_location_matches(v_request.customer_location, b.location)
        AND NOT EXISTS (
          SELECT 1 FROM public.urbanleads_buyer_request_matches m
          WHERE m.request_id = v_request.id AND m.business_id = b.id
        )
      ORDER BY b.created_at
    LOOP
      SELECT count(*) INTO v_category_hits
      FROM unnest(v_terms) AS t(term)
      WHERE t.term = ANY(public.urbanleads_buyer_request_terms(
        coalesce(v_business.business_type,'') || ' ' || coalesce(v_business.niche,'') || ' ' ||
        coalesce(v_business.description,'') || ' ' ||
        array_to_string(coalesce(v_business.services,'{}'::text[]),' '), 2, 100
      ));

      IF v_category_hits < v_min_category_hits OR NOT public.urbanleads_buyer_request_specialization_matches(
        v_request.category, v_request.requirement,
        coalesce(v_business.business_type,'') || ' ' || coalesce(v_business.niche,'') || ' ' ||
        coalesce(v_business.description,'') || ' ' || array_to_string(coalesce(v_business.services,'{}'::text[]),' ')
      ) THEN
        CONTINUE;
      END IF;

      SELECT count(*) INTO v_requirement_hits
      FROM unnest(v_requirement_terms) AS t(term)
      WHERE t.term = ANY(public.urbanleads_buyer_request_terms(
        coalesce(v_business.business_type,'') || ' ' || coalesce(v_business.niche,'') || ' ' ||
        coalesce(v_business.description,'') || ' ' ||
        array_to_string(coalesce(v_business.services,'{}'::text[]),' '), 2, 100
      ));

      v_match_score := least(100, 55 + least(v_category_hits,5) * 8 + least(v_requirement_hits,5) * 3);

      INSERT INTO public.leads(
        business_id, name, phone, email, message, source, status, score,
        intent_level, score_breakdown, score_reasons, score_disclaimer,
        qualification_status, qualification_notes, consent_at, consent_text,
        customer_location, intent_summary
      ) VALUES (
        v_business.id, v_request.customer_name, v_request.phone, v_request.email,
        v_request.requirement ||
          CASE WHEN v_request.budget IS NOT NULL THEN E'\nBudget: ' || left(v_request.budget,120) ELSE '' END ||
          CASE WHEN v_request.timeline IS NOT NULL THEN E'\nTimeline: ' || left(v_request.timeline,120) ELSE '' END,
        'UrbanLeads Buyer Request', 'New', 55,
        'Customer-submitted buying request',
        jsonb_build_object('buyer_request_match', v_match_score,
          'category_term_coverage', v_category_hits,
          'requirement_term_overlap', v_requirement_hits,
          'customer_submitted_requirement', true),
        jsonb_build_array('Customer submitted a requirement and explicitly consented to sharing'),
        'Customer-submitted request; matching score reflects relevance, not verified purchase probability.',
        'Unreviewed', 'Customer requested a response to this requirement.',
        v_request.consent_at, v_request.consent_text, v_request.customer_location,
        'Opt-in buyer request for ' || v_request.category || ' in ' || v_request.customer_location
      ) RETURNING id INTO v_lead_id;

      INSERT INTO public.urbanleads_buyer_request_matches(request_id,business_id,lead_id,match_score)
      VALUES(v_request.id,v_business.id,v_lead_id,v_match_score);

      INSERT INTO public.leadpilot_followups(business_id,lead_id,lead_reference,due_at,note)
      VALUES(v_business.id,v_lead_id,v_lead_id::text,now()+interval '24 hours',
        'Review and respond to this customer-submitted buyer request.');

      v_added := v_added + 1;
      v_total_matches := v_total_matches + 1;
      EXIT WHEN v_added >= 5;
    END LOOP;

    UPDATE public.urbanleads_buyer_requests r
    SET matched_business_count = (
      SELECT count(*) FROM public.urbanleads_buyer_request_matches m WHERE m.request_id = r.id
    )
    WHERE r.id = v_request.id;
  END LOOP;

  RETURN jsonb_build_object('processed_requests',v_requests,'new_matches',v_total_matches);
END;
$function$;
