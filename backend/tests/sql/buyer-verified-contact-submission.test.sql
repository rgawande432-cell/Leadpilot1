DO $$
DECLARE
  v_challenge uuid := gen_random_uuid();
  v_channel_hash text := repeat('a',64);
  v_code_hash text := repeat('b',64);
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
  BEGIN
    PERFORM public.submit_urbanleads_buyer_request_verified(v_payload,NULL,v_channel_hash);
    RAISE EXCEPTION 'Expected missing proof to be rejected';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'Expected missing proof to be rejected' THEN RAISE; END IF;
    IF SQLERRM NOT LIKE '%Verified buyer contact proof%' THEN RAISE; END IF;
  END;

  PERFORM public.create_urbanleads_buyer_otp_challenge(v_challenge,'phone',v_channel_hash,v_code_hash);
  v_status := public.verify_urbanleads_buyer_otp_challenge(v_challenge,v_channel_hash,v_code_hash);
  IF v_status <> 'verified' THEN RAISE EXCEPTION 'Expected OTP verification, got %',v_status; END IF;

  v_result := public.submit_urbanleads_buyer_request_verified(v_payload,v_challenge,v_channel_hash);
  IF coalesce((v_result->>'success')::boolean,false) IS NOT TRUE THEN
    RAISE EXCEPTION 'Verified buyer request was not accepted: %',v_result;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.urbanleads_buyer_requests
    WHERE dedupe_key = v_dedupe AND preferred_contact_method = 'whatsapp') THEN
    RAISE EXCEPTION 'Explicit preferred contact method was not persisted';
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
END $$;
