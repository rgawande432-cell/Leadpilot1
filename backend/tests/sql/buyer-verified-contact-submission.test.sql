DO $$
DECLARE
  v_challenge uuid := gen_random_uuid();
  v_business uuid;
  v_request uuid;
  v_lead uuid;
  v_channel_hash text := encode(digest(gen_random_uuid()::text,'sha256'),'hex');
  v_code_hash text := encode(digest(gen_random_uuid()::text,'sha256'),'hex');
  v_status text;
  v_result jsonb;
  v_dedupe text := repeat('c',64);
  v_payload jsonb := jsonb_build_object(
    'category','cement','requirement','Need 100 cement bags delivered to Baner Pune this week',
    'customer_location','Baner, Pune','customer_name','Synthetic OTP Integration Test',
    'phone','9000000002','contact_hash',repeat('d',64),'dedupe_key',repeat('c',64),
    'intent_score',80,'consent_at',now(),'preferred_contact_method','whatsapp','otp_channel','phone'
  );
BEGIN
  INSERT INTO public.businesses(name,business_type,niche,description,location,services,public_listing_enabled,buyer_requests_enabled)
  VALUES ('OTP Test Cement Supplier','Cement supplier','Cement','Cement bags supply','Baner, Pune',ARRAY['cement bags','construction_material:cement'],true,true)
  RETURNING id INTO v_business;

  BEGIN
    PERFORM public.submit_urbanleads_buyer_request_verified(v_payload,NULL,v_channel_hash);
    RAISE EXCEPTION 'Expected missing proof to be rejected';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'Expected missing proof to be rejected' THEN RAISE; END IF;
    IF SQLERRM NOT LIKE '%Verified buyer contact proof%' THEN RAISE; END IF;
  END;

  -- Missing proof must not create a buyer request, match, CRM lead or notification.
  IF EXISTS (SELECT 1 FROM public.urbanleads_buyer_requests WHERE dedupe_key = v_dedupe)
     OR EXISTS (SELECT 1 FROM public.leads WHERE message LIKE '%Need 100 cement bags delivered to Baner Pune this week%')
     OR EXISTS (SELECT 1 FROM public.leadpilot_notifications WHERE title ILIKE '%buyer%') THEN
    RAISE EXCEPTION 'Unverified submission promoted into request, CRM or notification';
  END IF;

  -- Invalid preference is rejected before proof consumption or request promotion.
  BEGIN
    PERFORM public.submit_urbanleads_buyer_request_verified(
      v_payload || jsonb_build_object('preferred_contact_method','sms'),
      gen_random_uuid(),v_channel_hash
    );
    RAISE EXCEPTION 'Expected invalid contact preference to be rejected';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'Expected invalid contact preference to be rejected' THEN RAISE; END IF;
    IF SQLERRM NOT LIKE '%Invalid buyer contact preference%' THEN RAISE; END IF;
  END;

  PERFORM public.create_urbanleads_buyer_otp_challenge(v_challenge,'phone',v_channel_hash,v_code_hash);
  v_status := public.verify_urbanleads_buyer_otp_challenge(v_challenge,v_channel_hash,v_code_hash);
  IF v_status <> 'verified' THEN RAISE EXCEPTION 'Expected OTP verification, got %',v_status; END IF;

  v_result := public.submit_urbanleads_buyer_request_verified(v_payload,v_challenge,v_channel_hash);
  IF coalesce((v_result->>'success')::boolean,false) IS NOT TRUE THEN
    RAISE EXCEPTION 'Verified buyer request was not accepted: %',v_result;
  END IF;
  SELECT id INTO v_request FROM public.urbanleads_buyer_requests
   WHERE dedupe_key = v_dedupe AND preferred_contact_method = 'whatsapp';
  IF v_request IS NULL THEN RAISE EXCEPTION 'Explicit preferred contact method was not persisted'; END IF;
  SELECT lead_id INTO v_lead FROM public.urbanleads_buyer_request_matches
   WHERE request_id = v_request AND business_id = v_business;
  IF v_lead IS NULL THEN RAISE EXCEPTION 'Verified request did not match the opted-in fixture supplier'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.leads WHERE id = v_lead AND preferred_contact_method = 'whatsapp') THEN
    RAISE EXCEPTION 'Buyer contact preference did not propagate into the CRM lead';
  END IF;

  BEGIN
    PERFORM public.submit_urbanleads_buyer_request_verified(v_payload,v_challenge,v_channel_hash);
    RAISE EXCEPTION 'Expected replayed proof to be rejected';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'Expected replayed proof to be rejected' THEN RAISE; END IF;
    IF SQLERRM NOT LIKE '%already used%' THEN RAISE; END IF;
  END;
  IF (SELECT count(*) FROM public.urbanleads_buyer_requests WHERE dedupe_key = v_dedupe) <> 1 THEN
    RAISE EXCEPTION 'OTP replay must not create another buyer request';
  END IF;
  IF has_function_privilege('anon','public.submit_urbanleads_buyer_request(jsonb)','EXECUTE')
     OR has_function_privilege('authenticated','public.submit_urbanleads_buyer_request(jsonb)','EXECUTE') THEN
    RAISE EXCEPTION 'Browser roles must not execute the raw buyer request RPC';
  END IF;

  DELETE FROM public.leadpilot_notifications WHERE lead_id = v_lead;
  DELETE FROM public.leadpilot_followups WHERE lead_id = v_lead;
  DELETE FROM public.urbanleads_buyer_request_matches WHERE request_id = v_request;
  DELETE FROM public.leads WHERE id = v_lead;
  DELETE FROM public.urbanleads_buyer_requests WHERE id = v_request;
  DELETE FROM public.urbanleads_buyer_request_attempts WHERE dedupe_key = v_dedupe;
  DELETE FROM public.urbanleads_buyer_otp_challenges WHERE id = v_challenge;
  DELETE FROM public.businesses WHERE id = v_business;
END $$;
