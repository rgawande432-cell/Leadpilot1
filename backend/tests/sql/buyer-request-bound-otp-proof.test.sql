-- Isolated request-bound OTP proof tests. Run after the existing buyer-request schema/migrations.
DO $$
DECLARE
 v_draft uuid:=gen_random_uuid();
 v_challenge uuid:=gen_random_uuid();
 v_payload jsonb;
 v_status text;
 v_result jsonb;
 v_request_id uuid;
 v_channel text:=encode(digest('919000000001','sha256'),'hex');
 v_code text:=repeat('b',64);
 v_proof text:=repeat('c',64);
 v_dedupe text:=encode(digest(gen_random_uuid()::text,'sha256'),'hex');
BEGIN
 v_payload:=jsonb_build_object(
  'category','cement','customer_location','Baner, Pune','requirement','Need 100 bags of PPC cement for home construction',
  'customer_name','Synthetic OTP Test','phone','+919000000001','email',null,
  'contact_hash',encode(digest('synthetic-otp-test','sha256'),'hex'),
  'dedupe_key',v_dedupe,'intent_score',65,'consent_at',now(),
  'otp_channel_kind','phone','otp_channel_hash',v_channel);
 PERFORM public.create_urbanleads_buyer_request_draft(v_draft,v_payload);
 BEGIN
  PERFORM public.create_urbanleads_buyer_request_otp(gen_random_uuid(),v_draft,'phone',repeat('a',64),v_code);
  RAISE EXCEPTION 'Challenge destination substitution unexpectedly succeeded';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM='Challenge destination substitution unexpectedly succeeded' THEN RAISE; END IF;
 END;
 PERFORM public.create_urbanleads_buyer_request_otp(v_challenge,v_draft,'phone',v_channel,v_code);
 v_status:=public.verify_urbanleads_buyer_request_otp(v_challenge,v_draft,v_channel,v_code);
 IF v_status<>'verified' THEN RAISE EXCEPTION 'Correct OTP was not verified: %',v_status; END IF;
 v_status:=public.verify_urbanleads_buyer_request_otp(v_challenge,v_draft,v_channel,repeat('f',64));
 IF v_status<>'invalid' THEN RAISE EXCEPTION 'Incorrect OTP was accepted after challenge verification: %',v_status; END IF;
 v_status:=public.verify_urbanleads_buyer_request_otp(v_challenge,v_draft,v_channel,v_code);
 IF v_status<>'verified' THEN RAISE EXCEPTION 'Correct OTP retry was not idempotently recognized: %',v_status; END IF;
 IF NOT public.bind_urbanleads_buyer_request_otp_proof(v_challenge,v_draft,v_channel,v_proof,now()+interval '4 minutes') THEN
  RAISE EXCEPTION 'Could not bind signed proof';
 END IF;
 IF public.bind_urbanleads_buyer_request_otp_proof(v_challenge,v_draft,v_channel,repeat('d',64),now()+interval '4 minutes') THEN
  RAISE EXCEPTION 'Proof binding must be one-time';
 END IF;
 v_result:=public.consume_urbanleads_buyer_request_otp_proof(v_challenge,v_draft,v_proof);
 IF coalesce((v_result->>'success')::boolean,false)=false THEN
  RAISE EXCEPTION 'Valid proof did not submit request: %',v_result;
 END IF;
 v_request_id:=(v_result->>'request_id')::uuid;
 IF NOT EXISTS(
  SELECT 1 FROM public.urbanleads_buyer_requests
  WHERE id=v_request_id AND contact_verified_at IS NOT NULL
    AND contact_verified_channel='phone' AND contact_verified_hash=v_channel
 ) THEN RAISE EXCEPTION 'Verified contact proof was not persisted on buyer request'; END IF;
 v_result:=public.consume_urbanleads_buyer_request_otp_proof(v_challenge,v_draft,v_proof);
 IF v_result->>'error'<>'draft_unavailable' THEN
  RAISE EXCEPTION 'Proof replay must fail: %',v_result;
 END IF;
END $$;

DO $$
DECLARE v_role text;
BEGIN
 FOREACH v_role IN ARRAY ARRAY['anon','authenticated'] LOOP
  BEGIN
   EXECUTE format('SET LOCAL ROLE %I',v_role);
   PERFORM public.create_urbanleads_buyer_request_draft(gen_random_uuid(),'{}'::jsonb);
   RAISE EXCEPTION '% unexpectedly executed protected draft RPC',v_role;
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;
 END LOOP;
END $$;

DO $$
DECLARE v_id uuid:=gen_random_uuid();
BEGIN
 SET LOCAL ROLE service_role;
 PERFORM public.create_urbanleads_buyer_request_draft(
  v_id,jsonb_build_object('phone','+919000000003','category','cement'));
 RESET ROLE;
END $$;

DO $$
DECLARE
 v_fn text;
 v_functions text[]:=ARRAY[
  'public.create_urbanleads_buyer_request_draft(uuid,jsonb)',
  'public.create_urbanleads_buyer_request_otp(uuid,uuid,text,text,text)',
  'public.verify_urbanleads_buyer_request_otp(uuid,uuid,text,text)',
  'public.bind_urbanleads_buyer_request_otp_proof(uuid,uuid,text,text,timestamp with time zone)',
  'public.consume_urbanleads_buyer_request_otp_proof(uuid,uuid,text)',
  'public.submit_urbanleads_buyer_request(jsonb)'
 ];
BEGIN
 FOREACH v_fn IN ARRAY v_functions LOOP
  IF has_function_privilege('anon',v_fn,'EXECUTE') OR has_function_privilege('authenticated',v_fn,'EXECUTE') THEN
   RAISE EXCEPTION 'Untrusted role can execute %',v_fn;
  END IF;
  IF NOT has_function_privilege('service_role',v_fn,'EXECUTE') THEN
   RAISE EXCEPTION 'service_role cannot execute %',v_fn;
  END IF;
 END LOOP;
END $$;

DO $$
DECLARE
 v_draft uuid:=gen_random_uuid();
 v_channel text:=encode(digest('919000000099','sha256'),'hex');
 v_code text:=repeat('e',64);
 v_status text;
 i integer;
BEGIN
 PERFORM public.create_urbanleads_buyer_request_draft(v_draft,jsonb_build_object('phone','+919000000099','otp_channel_kind','phone','otp_channel_hash',v_channel));
 FOR i IN 1..3 LOOP
  PERFORM public.create_urbanleads_buyer_request_otp(gen_random_uuid(),v_draft,'phone',v_channel,v_code);
 END LOOP;
 BEGIN
  PERFORM public.create_urbanleads_buyer_request_otp(gen_random_uuid(),v_draft,'phone',v_channel,v_code);
  RAISE EXCEPTION 'OTP issuance rate limit unexpectedly allowed a fourth challenge';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM='OTP issuance rate limit unexpectedly allowed a fourth challenge' THEN RAISE; END IF;
 END;
END $$;

DO $$
DECLARE
 v_draft uuid:=gen_random_uuid();
 v_challenge uuid:=gen_random_uuid();
 v_channel text:=encode(digest('919000000098','sha256'),'hex');
 v_status text;
 i integer;
BEGIN
 PERFORM public.create_urbanleads_buyer_request_draft(v_draft,jsonb_build_object('phone','+919000000098','otp_channel_kind','phone','otp_channel_hash',v_channel));
 PERFORM public.create_urbanleads_buyer_request_otp(v_challenge,v_draft,'phone',v_channel,repeat('e',64));
 FOR i IN 1..4 LOOP
  v_status:=public.verify_urbanleads_buyer_request_otp(v_challenge,v_draft,v_channel,repeat('f',64));
  IF v_status<>'invalid' THEN RAISE EXCEPTION 'Unexpected OTP attempt status % at %',v_status,i; END IF;
 END LOOP;
 v_status:=public.verify_urbanleads_buyer_request_otp(v_challenge,v_draft,v_channel,repeat('f',64));
 IF v_status<>'locked' THEN RAISE EXCEPTION 'Fifth incorrect OTP attempt did not lock challenge'; END IF;
END $$;

DO $$
DECLARE
 v_draft uuid:=gen_random_uuid();
 v_challenge uuid:=gen_random_uuid();
 v_contact text:=encode(digest('otp-rate-limited-submit-contact','sha256'),'hex');
 v_dedupe text:=encode(digest('otp-rate-limited-submit-dedupe','sha256'),'hex');
 v_channel text:=repeat('9',64);
 v_proof text:=repeat('8',64);
 v_result jsonb;
 i integer;
BEGIN
 PERFORM public.create_urbanleads_buyer_request_draft(v_draft,jsonb_build_object(
  'category','cement','customer_location','Baner, Pune',
  'requirement','Need cement for a home construction project',
  'customer_name','Synthetic Rate Limit Test','phone','+919000000097',
  'contact_hash',v_contact,'dedupe_key',v_dedupe,'intent_score',60,'consent_at',now(),
  'otp_channel_kind','phone','otp_channel_hash',v_channel));
 FOR i IN 1..5 LOOP
  INSERT INTO public.urbanleads_buyer_request_attempts(contact_hash,dedupe_key)
  VALUES(v_contact,encode(digest('otp-rate-limit-attempt-'||i,'sha256'),'hex'));
 END LOOP;
 PERFORM public.create_urbanleads_buyer_request_otp(v_challenge,v_draft,'phone',v_channel,repeat('7',64));
 IF public.verify_urbanleads_buyer_request_otp(v_challenge,v_draft,v_channel,repeat('7',64))<>'verified' THEN
  RAISE EXCEPTION 'Rate-limit proof fixture failed verification';
 END IF;
 PERFORM public.bind_urbanleads_buyer_request_otp_proof(v_challenge,v_draft,v_channel,v_proof,now()+interval '4 minutes');
 v_result:=public.consume_urbanleads_buyer_request_otp_proof(v_challenge,v_draft,v_proof);
 IF coalesce((v_result->>'rate_limited')::boolean,false)=false THEN
  RAISE EXCEPTION 'Expected buyer submission rate limit: %',v_result;
 END IF;
 IF EXISTS(SELECT 1 FROM public.urbanleads_buyer_request_otp_challenges WHERE id=v_challenge AND consumed_at IS NOT NULL) THEN
  RAISE EXCEPTION 'Rate-limited submission must not consume OTP proof';
 END IF;
 IF EXISTS(SELECT 1 FROM public.urbanleads_buyer_request_drafts WHERE id=v_draft AND submitted_at IS NOT NULL) THEN
  RAISE EXCEPTION 'Rate-limited submission must not finalize draft';
 END IF;
END $$;
