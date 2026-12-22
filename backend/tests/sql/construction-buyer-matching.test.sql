\set ON_ERROR_STOP on
DO $$
DECLARE
  v_first jsonb;
  v_unmatched jsonb;
  v_retry jsonb;
  v_first_id uuid;
  v_retry_id uuid;
  v_eligible_id uuid;
  v_count integer;
  v_notifications integer;
  v_followups integer;
  i integer;
BEGIN
  INSERT INTO public.businesses
    (name,business_type,niche,description,location,services,public_listing_enabled,buyer_requests_enabled)
  VALUES
    ('Cement Opt-in Test','Building materials','Cement retail','Stocks cement bags','Pune, Maharashtra, India',
      ARRAY['construction_material:cement','service_area:Baner, Pune'],true,true)
  RETURNING id INTO v_eligible_id;

  INSERT INTO public.businesses
    (name,business_type,niche,description,location,services,public_listing_enabled,buyer_requests_enabled)
  VALUES
    ('Cement Opt-out Test','Building materials','Cement retail','Stocks cement bags','Pune, Maharashtra, India',
      ARRAY['construction_material:cement','service_area:Baner, Pune'],true,false),
    ('Wrong Material Test','Building materials','TMT steel','Stocks steel','Pune, Maharashtra, India',
      ARRAY['construction_material:tmt steel','service_area:Baner, Pune'],true,true),
    ('Wrong Service Area Test','Building materials','Cement retail','Stocks cement bags','Wakad, Pune',
      ARRAY['construction_material:cement'],true,true);

  v_first := public.submit_urbanleads_buyer_request(jsonb_build_object(
    'category','cement',
    'requirement','Need cement bags delivered to my Baner Pune construction site for foundation work.',
    'customer_location','Baner, Pune, Maharashtra, India',
    'customer_name','Synthetic Cement Buyer Test',
    'phone','9000000001',
    'contact_hash',repeat('1',64),
    'dedupe_key',repeat('a',64),
    'consent_at',now(),
    'intent_score',85
  ));
  v_first_id := (v_first->>'request_id')::uuid;
  IF v_first->>'success' <> 'true' OR (v_first->>'matched_business_count')::integer <> 1 THEN
    RAISE EXCEPTION 'Expected exactly one opted-in cement supplier match, got %',v_first;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.urbanleads_buyer_request_matches
    WHERE request_id=v_first_id AND business_id=v_eligible_id
  ) THEN RAISE EXCEPTION 'Eligible material/service-area supplier was not matched'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.urbanleads_buyer_request_matches m
    JOIN public.businesses b ON b.id=m.business_id
    WHERE m.request_id=v_first_id AND b.name IN ('Cement Opt-out Test','Wrong Material Test','Wrong Service Area Test')
  ) THEN RAISE EXCEPTION 'Opt-out, wrong-material or wrong-area supplier was matched'; END IF;

  SELECT count(*) INTO v_notifications FROM public.leadpilot_notifications n
  JOIN public.urbanleads_buyer_request_matches m ON m.lead_id=n.lead_id
  WHERE m.request_id=v_first_id AND n.notification_type='new_enquiry';
  IF v_notifications <> 1 THEN RAISE EXCEPTION 'Expected one CRM notification for first match, got %',v_notifications; END IF;

  v_unmatched := public.submit_urbanleads_buyer_request(jsonb_build_object(
    'category','sand',
    'requirement','Need sand delivered to my Baner Pune construction site for a residential slab project.',
    'customer_location','Baner, Pune, Maharashtra, India',
    'customer_name','Synthetic Sand Buyer Test',
    'phone','9000000002',
    'contact_hash',repeat('2',64),
    'dedupe_key',repeat('b',64),
    'consent_at',now(),
    'intent_score',80
  ));
  v_retry_id := (v_unmatched->>'request_id')::uuid;
  IF v_unmatched->>'success' <> 'true' OR (v_unmatched->>'pending_match') <> 'true'
     OR (v_unmatched->>'matched_business_count')::integer <> 0 THEN
    RAISE EXCEPTION 'Unmatched consented request should remain pending for retry, got %',v_unmatched;
  END IF;

  FOR i IN 1..6 LOOP
    INSERT INTO public.businesses
      (name,business_type,niche,description,location,services,public_listing_enabled,buyer_requests_enabled)
    VALUES
      ('Sand Supplier Test '||i,'Building materials','Sand supply','Stocks construction sand','Pune, Maharashtra, India',
       ARRAY['construction_material:sand','service_area:Baner, Pune'],true,true);
  END LOOP;

  v_retry := public.match_pending_urbanleads_buyer_requests(50);
  SELECT matched_business_count INTO v_count FROM public.urbanleads_buyer_requests WHERE id=v_retry_id;
  IF v_count <> 5 THEN RAISE EXCEPTION 'Retry must cap delivery at five suppliers; got %',v_count; END IF;
  SELECT count(*) INTO v_count FROM public.urbanleads_buyer_request_matches WHERE request_id=v_retry_id;
  IF v_count <> 5 THEN RAISE EXCEPTION 'Retry created a non-five match count: %',v_count; END IF;

  SELECT count(*) INTO v_notifications FROM public.leadpilot_notifications n
  JOIN public.urbanleads_buyer_request_matches m ON m.lead_id=n.lead_id
  WHERE m.request_id=v_retry_id AND n.notification_type='new_enquiry';
  SELECT count(*) INTO v_followups FROM public.leadpilot_followups f
  JOIN public.urbanleads_buyer_request_matches m ON m.lead_id=f.lead_id
  WHERE m.request_id=v_retry_id;
  IF v_notifications <> 5 THEN RAISE EXCEPTION 'Expected five notifications for retry matches, got %',v_notifications; END IF;
  IF v_followups <> 5 THEN RAISE EXCEPTION 'Expected five CRM follow-ups for retry matches, got %',v_followups; END IF;

  v_unmatched := public.submit_urbanleads_buyer_request(jsonb_build_object(
    'category','sand',
    'requirement','Need sand delivered to my Baner Pune construction site for a residential slab project.',
    'customer_location','Baner, Pune, Maharashtra, India',
    'customer_name','Synthetic Sand Buyer Test',
    'phone','9000000002',
    'contact_hash',repeat('2',64),
    'dedupe_key',repeat('b',64),
    'consent_at',now(),
    'intent_score',80
  ));
  IF v_unmatched->>'duplicate' <> 'true' THEN RAISE EXCEPTION 'Repeated request was not treated as duplicate: %',v_unmatched; END IF;
  SELECT count(*) INTO v_count FROM public.urbanleads_buyer_request_matches WHERE request_id=v_retry_id;
  IF v_count <> 5 THEN RAISE EXCEPTION 'Duplicate retry changed the five-supplier cap: %',v_count; END IF;
END $$;
