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
  v_category text;
  v_category_supplier uuid;
  v_category_result jsonb;
  v_category_request_id uuid;
  v_categories text[] := ARRAY['cement','tmt steel','bricks','sand','aggregate','ready-mix concrete','concrete/aac blocks','other construction material'];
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

  -- Revoking a supplier after a completed match must not erase historical CRM evidence.
  -- It must, however, prevent any future retry from adding another delivery to that supplier.
  UPDATE public.businesses SET buyer_requests_enabled=false WHERE id=v_eligible_id;
  PERFORM public.match_pending_urbanleads_buyer_requests(50);
  IF NOT EXISTS (
    SELECT 1 FROM public.urbanleads_buyer_request_matches
    WHERE request_id=v_first_id AND business_id=v_eligible_id
  ) THEN RAISE EXCEPTION 'Supplier opt-out must not silently delete an existing match record'; END IF;
  IF (SELECT count(*) FROM public.leads WHERE business_id=v_eligible_id AND source='UrbanLeads Buyer Request') <> 1 THEN
    RAISE EXCEPTION 'Supplier opt-out must not delete the existing CRM enquiry'; END IF;
  IF (SELECT count(*) FROM public.leadpilot_notifications n
      JOIN public.urbanleads_buyer_request_matches m ON m.lead_id=n.lead_id
      WHERE m.request_id=v_first_id AND n.notification_type='new_enquiry') <> 1 THEN
    RAISE EXCEPTION 'Supplier opt-out must not duplicate historical notification records'; END IF;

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

  -- A supplier opting out while the request is pending must be excluded by retry.
  UPDATE public.businesses SET buyer_requests_enabled=false
  WHERE name='Sand Supplier Test 1';

  v_retry := public.match_pending_urbanleads_buyer_requests(50);
  IF EXISTS (
    SELECT 1 FROM public.urbanleads_buyer_request_matches m
    JOIN public.businesses b ON b.id=m.business_id
    WHERE m.request_id=v_retry_id AND b.name='Sand Supplier Test 1'
  ) THEN RAISE EXCEPTION 'Retry must exclude a supplier that opted out before matching'; END IF;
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

  -- Every buyer-form category must match only a supplier carrying its exact canonical tag.
  FOREACH v_category IN ARRAY v_categories LOOP
    INSERT INTO public.businesses
      (name,business_type,niche,description,location,services,public_listing_enabled,buyer_requests_enabled)
    VALUES
      ('Exact Category Supplier '||v_category,'Building materials',v_category||' supplier',
       'Stocks and supplies '||v_category||' for local construction projects','Nashik, Maharashtra, India',
       ARRAY['construction_material:'||v_category,'service_area:Gangapur Road, Nashik'],true,true)
    RETURNING id INTO v_category_supplier;

    v_category_result := public.submit_urbanleads_buyer_request(jsonb_build_object(
      'category',v_category,
      'requirement','I need to purchase '||v_category||' for my residential construction project in Nashik. Please share a quotation.',
      'customer_location','Gangapur Road, Nashik, Maharashtra, India',
      'customer_name','Synthetic Category Buyer',
      'phone','9000000099',
      'contact_hash',md5('category-contact-'||v_category)||md5('category-contact-extra-'||v_category),
      'dedupe_key',md5('category-dedupe-'||v_category)||md5('category-dedupe-extra-'||v_category),
      'consent_at',now(),
      'intent_score',85
    ));
    v_category_request_id := (v_category_result->>'request_id')::uuid;
    IF v_category_result->>'success' <> 'true'
       OR (v_category_result->>'matched_business_count')::integer <> 1 THEN
      RAISE EXCEPTION 'Category % should match exactly one opted-in exact-tag supplier, got %',v_category,v_category_result;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.urbanleads_buyer_request_matches
      WHERE request_id=v_category_request_id AND business_id=v_category_supplier
    ) THEN
      RAISE EXCEPTION 'Category % did not match its exact canonical supplier tag',v_category;
    END IF;
    IF (SELECT count(*) FROM public.leadpilot_notifications n
        JOIN public.urbanleads_buyer_request_matches m ON m.lead_id=n.lead_id
        WHERE m.request_id=v_category_request_id AND n.notification_type='new_enquiry') <> 1 THEN
      RAISE EXCEPTION 'Category % did not create exactly one supplier notification',v_category;
    END IF;
    IF (SELECT count(*) FROM public.leadpilot_followups f
        JOIN public.urbanleads_buyer_request_matches m ON m.lead_id=f.lead_id
        WHERE m.request_id=v_category_request_id) <> 1 THEN
      RAISE EXCEPTION 'Category % did not create exactly one CRM follow-up',v_category;
    END IF;
  END LOOP;

END $$;


-- Buyer OTP persistence/RPC: wrong attempts are serialized and successful challenges are one-use.
DO $$
DECLARE
  v_id uuid := gen_random_uuid();
  v_second uuid := gen_random_uuid();
  v_result text;
  i integer;
BEGIN
  PERFORM public.create_urbanleads_buyer_otp_challenge(
    v_id,'email',repeat('1',64),repeat('a',64)
  );
  FOR i IN 1..5 LOOP
    v_result := public.verify_urbanleads_buyer_otp_challenge(v_id,repeat('1',64),repeat('b',64));
  END LOOP;
  IF v_result <> 'locked' THEN RAISE EXCEPTION 'Five incorrect OTP attempts should lock challenge, got %',v_result; END IF;
  IF (SELECT attempt_count FROM public.urbanleads_buyer_otp_challenges WHERE id=v_id) <> 5 THEN
    RAISE EXCEPTION 'OTP attempt counter did not reach five';
  END IF;
  IF public.verify_urbanleads_buyer_otp_challenge(v_id,repeat('1',64),repeat('a',64)) <> 'locked' THEN
    RAISE EXCEPTION 'Locked OTP challenge must not verify';
  END IF;

  PERFORM public.create_urbanleads_buyer_otp_challenge(
    v_second,'phone',repeat('2',64),repeat('c',64)
  );
  IF public.verify_urbanleads_buyer_otp_challenge(v_second,repeat('2',64),repeat('c',64)) <> 'verified' THEN
    RAISE EXCEPTION 'Correct OTP should verify';
  END IF;
  IF public.verify_urbanleads_buyer_otp_challenge(v_second,repeat('2',64),repeat('c',64)) <> 'consumed' THEN
    RAISE EXCEPTION 'Verified OTP must be consumed and one-use';
  END IF;
  IF public.verify_urbanleads_buyer_otp_challenge(v_second,repeat('3',64),repeat('c',64)) <> 'invalid' THEN
    RAISE EXCEPTION 'OTP must be bound to the same contact hash';
  END IF;
END $$;
