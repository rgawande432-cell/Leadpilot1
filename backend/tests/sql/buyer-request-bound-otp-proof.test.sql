-- Isolated request-bound OTP proof tests. Run after the existing buyer-request schema/migrations.
DO $$
DECLARE
 v_draft uuid:=gen_random_uuid();
 v_challenge uuid:=gen_random_uuid();
 v_payload jsonb;
 v_status text;
 v_result jsonb;
 v_channel text:=encode(digest('919000000001','sha256'),'hex');
 v_code text:=repeat('b',64);
 v_proof text:=repeat('c',64);
 v_dedupe text:=encode(digest(gen_random_uuid()::text,'sha256'),'hex');
BEGIN
 v_payload:=jsonb_build_object(
  'category','cement','customer_location','Baner, Pune','requirement','Need 100 bags of PPC cement for home construction',
  'customer_name','Synthetic OTP Test','phone','+919000000001','email',null,
  'contact_hash',encode(digest('synthetic-otp-test','sha256'),'hex'),
  'dedupe_key',v_dedupe,'intent_score',65,'consent_at',now());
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
