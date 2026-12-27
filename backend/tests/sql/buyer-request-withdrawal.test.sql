INSERT INTO public.businesses(id,owner_user_id,name) VALUES
('10000000-0000-0000-0000-000000000001','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','Owner A Business'),
('10000000-0000-0000-0000-000000000002','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','Owner B Business');

INSERT INTO public.urbanleads_buyer_requests(
 id,category,requirement,customer_location,customer_name,phone,email,dedupe_key,consent_at,consent_text,
 contact_verified_at,contact_verified_channel,contact_verified_hash,matched_business_count
) VALUES
('20000000-0000-0000-0000-000000000001','modular kitchen','Need modular kitchen installation for 2BHK apartment','Baner, Pune','Active Buyer','+919876543210','active@example.test','active-dedupe',now(),'Explicit buyer consent',now(),'phone',repeat('a',64),1),
('20000000-0000-0000-0000-000000000002','modular kitchen','Need modular kitchen installation for 3BHK apartment','Aundh, Pune','Revoked Buyer','+919876543211','revoked@example.test','revoked-dedupe',now(),'Explicit buyer consent',now(),'phone',repeat('b',64),1);

INSERT INTO public.leads(id,business_id,name,phone,email,message,source,status,qualification_status,qualification_notes) VALUES
('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Active Buyer','+919876543210','active@example.test','Need modular kitchen installation for 2BHK apartment','UrbanLeads Buyer Request','New','Unreviewed','Customer requested a response.'),
('30000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','Revoked Buyer','+919876543211','revoked@example.test','Need modular kitchen installation for 3BHK apartment','UrbanLeads Buyer Request','New','Unreviewed','Customer requested a response.');

INSERT INTO public.urbanleads_buyer_request_matches(request_id,business_id,lead_id,match_score) VALUES
('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001',88),
('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000002',86);

INSERT INTO public.leadpilot_followups(business_id,lead_id,lead_reference,due_at,note) VALUES
('10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','active-lead',now()+interval '24 hours','Review and respond.'),
('10000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000002','revoked-lead',now()+interval '24 hours','Review and respond.');

DO $tests$
DECLARE
 v_challenge uuid:='40000000-0000-0000-0000-000000000002';
 v_expired_challenge uuid:='40000000-0000-0000-0000-000000000003';
 v_approval uuid; v_result jsonb; v_status text; v_direct integer; v_match jsonb;
BEGIN
 SELECT count(*) INTO v_direct FROM public.urbanleads_buyer_requests r
  WHERE r.consent_at IS NOT NULL AND r.consent_text IS NOT NULL
    AND r.consent_revoked_at IS NULL AND r.matched_business_count<5;
 IF v_direct<2 THEN RAISE EXCEPTION 'Expected at least the two active/revoked fixture requests, found %',v_direct; END IF;
 v_match:=public.match_pending_urbanleads_buyer_requests(50);
 IF coalesce((v_match->>'eligible_requests')::integer,0)<>v_direct THEN
  RAISE EXCEPTION 'Pending matcher returned %, direct eligible count %',v_match,v_direct;
 END IF;
 BEGIN
  PERFORM public.create_urbanleads_buyer_withdrawal_challenge(
   '20000000-0000-0000-0000-000000000002',gen_random_uuid(),'phone',repeat('a',64),repeat('c',64));
  RAISE EXCEPTION 'Challenge accepted a substituted contact hash';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM='Challenge accepted a substituted contact hash' THEN RAISE; END IF;
 END;
 -- An expired verified challenge must not be accepted for a new operator approval.
 PERFORM public.create_urbanleads_buyer_withdrawal_challenge(
  '20000000-0000-0000-0000-000000000002',v_expired_challenge,'phone',repeat('b',64),repeat('e',64));
 v_status:=public.verify_urbanleads_buyer_withdrawal_challenge(
  v_expired_challenge,'20000000-0000-0000-0000-000000000002',repeat('b',64),repeat('e',64));
 IF v_status<>'verified' THEN RAISE EXCEPTION 'Expired-proof fixture did not verify'; END IF;
 IF NOT public.bind_urbanleads_buyer_withdrawal_proof(
  v_expired_challenge,'20000000-0000-0000-0000-000000000002',repeat('b',64),repeat('f',64),now()+interval '1 minute') THEN
  RAISE EXCEPTION 'Could not bind expired-proof fixture'; END IF;
 UPDATE public.urbanleads_buyer_request_withdrawal_challenges
 SET expires_at=now()-interval '1 second' WHERE id=v_expired_challenge;
 v_result:=public.approve_urbanleads_buyer_withdrawal(v_expired_challenge,'trusted-operator-1',
  'Expired proof must not be approved');
 IF coalesce((v_result->>'success')::boolean,false) THEN
  RAISE EXCEPTION 'Operator approval accepted an expired proof'; END IF;

 PERFORM public.create_urbanleads_buyer_withdrawal_challenge(
  '20000000-0000-0000-0000-000000000002',v_challenge,'phone',repeat('b',64),repeat('c',64));
 v_status:=public.verify_urbanleads_buyer_withdrawal_challenge(v_challenge,
  '20000000-0000-0000-0000-000000000002',repeat('b',64),repeat('c',64));
 IF v_status<>'verified' THEN RAISE EXCEPTION 'Verified buyer withdrawal challenge failed: %',v_status; END IF;
 v_status:=public.verify_urbanleads_buyer_withdrawal_challenge(
  v_challenge,'20000000-0000-0000-0000-000000000002',repeat('b',64),repeat('f',64));
 IF v_status<>'invalid' THEN RAISE EXCEPTION 'Incorrect withdrawal OTP was accepted after verification: %',v_status; END IF;
 v_status:=public.verify_urbanleads_buyer_withdrawal_challenge(
  v_challenge,'20000000-0000-0000-0000-000000000002',repeat('b',64),repeat('c',64));
 IF v_status<>'verified' THEN RAISE EXCEPTION 'Correct withdrawal OTP retry was not recognized: %',v_status; END IF;
 IF NOT public.bind_urbanleads_buyer_withdrawal_proof(v_challenge,
  '20000000-0000-0000-0000-000000000002',repeat('b',64),repeat('d',64),now()+interval '4 minutes') THEN
  RAISE EXCEPTION 'Could not bind withdrawal proof';
 END IF;
 v_result:=public.approve_urbanleads_buyer_withdrawal(v_challenge,'trusted-operator-1',
  'Buyer verified identity and requested removal of contact sharing');
 IF coalesce((v_result->>'success')::boolean,false)=false THEN RAISE EXCEPTION 'Operator approval failed: %',v_result; END IF;
 v_approval:=(v_result->>'approval_id')::uuid;
 -- A recorded operator approval remains retryable if the first worker call fails
 -- and the short-lived buyer proof expires before the operator retries.
 UPDATE public.urbanleads_buyer_request_withdrawal_challenges
 SET proof_expires_at=now()-interval '1 second' WHERE id=v_challenge;
 v_result:=public.approve_urbanleads_buyer_withdrawal(v_challenge,'trusted-operator-1',
  'Buyer verified identity and requested removal of contact sharing');
 IF (v_result->>'approval_id')::uuid IS DISTINCT FROM v_approval THEN
  RAISE EXCEPTION 'Previously recorded approval was not reused for worker retry: %',v_result; END IF;
 v_result:=public.apply_urbanleads_buyer_withdrawal_approval(v_approval);
 IF coalesce((v_result->>'revoked')::boolean,false)=false THEN RAISE EXCEPTION 'Worker failed to revoke request: %',v_result; END IF;
 v_result:=public.revoke_urbanleads_buyer_request_consent(
  '20000000-0000-0000-0000-000000000002','trusted-operator-1','privacy_admin',
  'Buyer verified identity and requested removal of contact sharing');
 IF coalesce((v_result->>'already_revoked')::boolean,false)=false THEN
  RAISE EXCEPTION 'Duplicate revocation was not idempotent: %',v_result;
 END IF;
 IF (SELECT count(*) FROM public.urbanleads_buyer_request_revocation_audit
     WHERE request_id='20000000-0000-0000-0000-000000000002')<>1 THEN
  RAISE EXCEPTION 'Expected one immutable revocation audit event';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.urbanleads_buyer_requests
   WHERE id='20000000-0000-0000-0000-000000000002' AND consent_revoked_at IS NOT NULL
    AND contact_verified_at IS NOT NULL AND consent_revoked_by='trusted-operator-1') THEN
  RAISE EXCEPTION 'Revocation audit or verified contact missing';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.leads WHERE id='30000000-0000-0000-0000-000000000002'
   AND phone IS NULL AND email IS NULL AND qualification_status='Consent revoked') THEN
  RAISE EXCEPTION 'Revoked lead remains contactable';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.leadpilot_followups WHERE lead_id='30000000-0000-0000-0000-000000000002'
   AND completed_at IS NOT NULL) THEN RAISE EXCEPTION 'Revoked follow-up was not cancelled'; END IF;
 IF EXISTS(SELECT 1 FROM public.leadpilot_notifications WHERE lead_id='30000000-0000-0000-0000-000000000002') THEN
  RAISE EXCEPTION 'Revoked notification remains';
 END IF;
 IF (public.match_pending_urbanleads_buyer_requests(50)->>'eligible_requests')::integer<>v_direct-1 THEN
  RAISE EXCEPTION 'Revoked request remains pending-match eligible or unrelated eligible requests changed';
 END IF;
 IF has_function_privilege('anon','public.revoke_urbanleads_buyer_request_consent(uuid,text,text,text)','EXECUTE')
  OR has_function_privilege('authenticated','public.revoke_urbanleads_buyer_request_consent(uuid,text,text,text)','EXECUTE')
  OR has_function_privilege('anon','public.apply_urbanleads_buyer_withdrawal_approval(uuid)','EXECUTE')
  OR has_function_privilege('authenticated','public.apply_urbanleads_buyer_withdrawal_approval(uuid)','EXECUTE')
  OR NOT has_function_privilege('service_role','public.apply_urbanleads_buyer_withdrawal_approval(uuid)','EXECUTE') THEN
  RAISE EXCEPTION 'Withdrawal or worker RPC grants are not service-role-only';
 END IF;
END $tests$;

DO $withdrawal_acl$
DECLARE v_fn text;
 v_functions text[]:=ARRAY[
  'public.create_urbanleads_buyer_withdrawal_challenge(uuid,uuid,text,text,text)',
  'public.verify_urbanleads_buyer_withdrawal_challenge(uuid,uuid,text,text)',
  'public.bind_urbanleads_buyer_withdrawal_proof(uuid,uuid,text,text,timestamp with time zone)',
  'public.approve_urbanleads_buyer_withdrawal(uuid,text,text)',
  'public.revoke_urbanleads_buyer_request_consent(uuid,text,text,text)',
  'public.apply_urbanleads_buyer_withdrawal_approval(uuid)'
 ];
BEGIN
 FOREACH v_fn IN ARRAY v_functions LOOP
  IF has_function_privilege('anon',v_fn,'EXECUTE')
    OR has_function_privilege('authenticated',v_fn,'EXECUTE') THEN
   RAISE EXCEPTION 'Untrusted role can execute withdrawal RPC %',v_fn;
  END IF;
  IF NOT has_function_privilege('service_role',v_fn,'EXECUTE') THEN
   RAISE EXCEPTION 'service_role cannot execute withdrawal RPC %',v_fn;
  END IF;
 END LOOP;
END $withdrawal_acl$;

DO $denial$
BEGIN
 BEGIN
  SET LOCAL ROLE anon;
  PERFORM public.revoke_urbanleads_buyer_request_consent(
   '20000000-0000-0000-0000-000000000001','forged','privacy_admin','forged actor attempt');
  RAISE EXCEPTION 'anon unexpectedly executed revocation RPC';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 RESET ROLE;
 BEGIN
  SET LOCAL ROLE authenticated;
  PERFORM public.apply_urbanleads_buyer_withdrawal_approval(gen_random_uuid());
  RAISE EXCEPTION 'authenticated unexpectedly executed worker RPC';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 RESET ROLE;
END $denial$;

DO $rate_limit$
DECLARE v_id uuid; i integer; j integer; v_status text;
BEGIN
 FOR i IN 1..3 LOOP
  v_id:=gen_random_uuid();
  PERFORM public.create_urbanleads_buyer_withdrawal_challenge(
   '20000000-0000-0000-0000-000000000001',v_id,'phone',repeat('a',64),repeat('a',64));
  IF i=1 THEN
   FOR j IN 1..4 LOOP
    v_status:=public.verify_urbanleads_buyer_withdrawal_challenge(
     v_id,'20000000-0000-0000-0000-000000000001',repeat('a',64),repeat('b',64));
    IF v_status<>'invalid' THEN RAISE EXCEPTION 'Wrong withdrawal OTP attempt % returned %',j,v_status; END IF;
   END LOOP;
   v_status:=public.verify_urbanleads_buyer_withdrawal_challenge(
    v_id,'20000000-0000-0000-0000-000000000001',repeat('a',64),repeat('b',64));
   IF v_status<>'locked' THEN RAISE EXCEPTION 'Fifth wrong withdrawal OTP attempt did not lock'; END IF;
  END IF;
 END LOOP;
 BEGIN
  PERFORM public.create_urbanleads_buyer_withdrawal_challenge(
   '20000000-0000-0000-0000-000000000001',gen_random_uuid(),'phone',repeat('a',64),repeat('a',64));
  RAISE EXCEPTION 'Withdrawal issuance rate limit allowed a fourth challenge';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM='Withdrawal issuance rate limit allowed a fourth challenge' THEN RAISE; END IF;
 END;
END $rate_limit$;

DO $service_role$
DECLARE v_result jsonb;
BEGIN
 SET LOCAL ROLE service_role;
 v_result:=public.revoke_urbanleads_buyer_request_consent(
  '20000000-0000-0000-0000-000000000001','service-role-test','support_verified',
  'Synthetic service role execution test');
 IF coalesce((v_result->>'revoked')::boolean,false)=false THEN
  RAISE EXCEPTION 'service_role could not execute revocation: %',v_result;
 END IF;
 RESET ROLE;
END $service_role$;

DO $audit_immutable$
BEGIN
 BEGIN
  UPDATE public.urbanleads_buyer_request_revocation_audit
  SET reason='Attempted audit rewrite'
  WHERE request_id='20000000-0000-0000-0000-000000000002';
  RAISE EXCEPTION 'Revocation audit mutation unexpectedly succeeded';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM='Revocation audit mutation unexpectedly succeeded' THEN RAISE; END IF;
 END;
 IF has_table_privilege('service_role','public.urbanleads_buyer_request_revocation_audit','UPDATE')
   OR has_table_privilege('service_role','public.urbanleads_buyer_request_revocation_audit','DELETE') THEN
  RAISE EXCEPTION 'service_role can mutate immutable revocation audit';
 END IF;
END $audit_immutable$;
