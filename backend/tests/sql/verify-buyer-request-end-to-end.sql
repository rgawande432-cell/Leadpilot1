DO $$
DECLARE
  v_match_result jsonb;
  v_no_match_result jsonb;
  v_business_id uuid;
  v_lead_count integer;
  v_request_count integer;
  v_match_count integer;
BEGIN
  INSERT INTO public.businesses(
    name,business_type,niche,description,location,services,
    public_listing_enabled,buyer_requests_enabled
  ) VALUES (
    'UrbanLeads SQL Test HVAC','HVAC technician','Air conditioning service',
    'Local AC repair and maintenance','Pune, Maharashtra, India',
    ARRAY['AC repair','HVAC maintenance'],true,true
  ) RETURNING id INTO v_business_id;

  -- A buyer using a different common category phrase must reach the opted-in business.
  v_match_result := public.submit_urbanleads_buyer_request(jsonb_build_object(
    'category','Air conditioner repair',
    'requirement','I need an AC technician to repair my home air conditioner.',
    'customer_location','Baner, Pune, Maharashtra, India',
    'customer_name','SQL Integration Buyer',
    'phone','9000000001',
    'contact_hash',repeat('a',64),
    'dedupe_key',repeat('b',64),
    'consent_at',now(),
    'intent_score',82
  ));

  IF coalesce((v_match_result->>'success')::boolean,false) IS NOT TRUE
     OR coalesce((v_match_result->>'matched_business_count')::integer,0) <> 1 THEN
    RAISE EXCEPTION 'Expected one opted-in HVAC match, got %',v_match_result;
  END IF;

  SELECT count(*) INTO v_lead_count
  FROM public.leads
  WHERE business_id=v_business_id
    AND source='UrbanLeads Buyer Request'
    AND phone='9000000001';

  IF v_lead_count <> 1 THEN
    RAISE EXCEPTION 'Expected exactly one CRM lead for the opted-in business, got %',v_lead_count;
  END IF;

  SELECT count(*) INTO v_match_count
  FROM public.urbanleads_buyer_request_matches m
  JOIN public.leads l ON l.id=m.lead_id
  WHERE m.business_id=v_business_id AND l.phone='9000000001';

  IF v_match_count <> 1 THEN
    RAISE EXCEPTION 'Expected one explicit buyer-request match record, got %',v_match_count;
  END IF;

  SELECT count(*) INTO v_request_count
  FROM public.urbanleads_buyer_requests
  WHERE dedupe_key=repeat('b',64) AND matched_business_count=1;

  IF v_request_count <> 1 THEN
    RAISE EXCEPTION 'Expected matched buyer request to be retained for consented handoff';
  END IF;

  -- A business that has not opted in must never receive a lead.
  INSERT INTO public.businesses(
    name,business_type,niche,description,location,services,
    public_listing_enabled,buyer_requests_enabled
  ) VALUES (
    'UrbanLeads SQL Test Non Opt-in','Pharmacy','Medical store',
    'Pharmacy retailer','Pune, Maharashtra, India',
    ARRAY['Pharmacy'],true,false
  );

  v_no_match_result := public.submit_urbanleads_buyer_request(jsonb_build_object(
    'category','Pharmacy',
    'requirement','I need a nearby pharmacy for a medicine purchase today.',
    'customer_location','Pune, Maharashtra, India',
    'customer_name','SQL No Match Buyer',
    'phone','9000000002',
    'contact_hash',repeat('c',64),
    'dedupe_key',repeat('d',64),
    'consent_at',now(),
    'intent_score',75
  ));

  IF coalesce((v_no_match_result->>'success')::boolean,false) IS NOT TRUE
     OR coalesce((v_no_match_result->>'matched_business_count')::integer,0) <> 0 THEN
    RAISE EXCEPTION 'Non-opted-in business should produce zero matches, got %',v_no_match_result;
  END IF;

  IF EXISTS (SELECT 1 FROM public.urbanleads_buyer_requests WHERE dedupe_key=repeat('d',64)) THEN
    RAISE EXCEPTION 'No-match buyer request must not be retained';
  END IF;

  IF EXISTS (SELECT 1 FROM public.leads WHERE phone='9000000002') THEN
    RAISE EXCEPTION 'No-match buyer request must not create a CRM lead';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.urbanleads_buyer_request_attempts WHERE dedupe_key=repeat('d',64)) THEN
    RAISE EXCEPTION 'Privacy-minimized rate-limit hash should still be recorded';
  END IF;
END $$;
