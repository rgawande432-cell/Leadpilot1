INSERT INTO public.businesses(id,owner_user_id,name) VALUES
('10000000-0000-0000-0000-000000000001','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','Owner A Business'),
('10000000-0000-0000-0000-000000000002','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','Owner B Business');

INSERT INTO public.urbanleads_buyer_requests(
 id,category,requirement,customer_location,customer_name,phone,email,dedupe_key,consent_at,consent_text,matched_business_count
) VALUES
('20000000-0000-0000-0000-000000000001','modular kitchen','Need modular kitchen installation for 2BHK apartment','Baner, Pune','Active Buyer','+919876543210','active@example.test','active-dedupe',now(),'Explicit buyer consent',1),
('20000000-0000-0000-0000-000000000002','modular kitchen','Need modular kitchen installation for 3BHK apartment','Aundh, Pune','Revoked Buyer','+919876543211','revoked@example.test','revoked-dedupe',now(),'Explicit buyer consent',1);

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
  v_result jsonb;
  v_active_notification integer;
  v_revoked_notification integer;
  v_eligible integer;
BEGIN
  SELECT count(*) INTO v_active_notification
  FROM public.leadpilot_notifications
  WHERE lead_id='30000000-0000-0000-0000-000000000001'
    AND business_id='10000000-0000-0000-0000-000000000001'
    AND notification_type='new_enquiry';
  IF v_active_notification <> 1 THEN RAISE EXCEPTION 'Transactional business-scoped notification missing'; END IF;

  IF EXISTS (
    SELECT 1 FROM public.leadpilot_notifications
    WHERE lead_id='30000000-0000-0000-0000-000000000001'
      AND (message ILIKE '%Active Buyer%' OR message ILIKE '%active@example.test%'
        OR message ILIKE '%9876543210%' OR message ILIKE '%modular kitchen installation%')
  ) THEN RAISE EXCEPTION 'Buyer notification leaked personal/contact or free-text requirement data'; END IF;

  -- Retry insertion against the same lead/type key must be a no-op.
  INSERT INTO public.leadpilot_notifications(business_id,lead_id,notification_type,title,message)
  VALUES('10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001',
    'new_enquiry','Retry','Retry payload')
  ON CONFLICT (lead_id,notification_type) WHERE lead_id IS NOT NULL DO NOTHING;
  IF (SELECT count(*) FROM public.leadpilot_notifications
      WHERE lead_id='30000000-0000-0000-0000-000000000001' AND notification_type='new_enquiry') <> 1
    THEN RAISE EXCEPTION 'Duplicate notification retry was not idempotent'; END IF;

  v_result := public.match_pending_urbanleads_buyer_requests(50);
  v_eligible := (v_result->>'eligible_requests')::integer;
  IF v_eligible <> 2 THEN RAISE EXCEPTION 'Expected two initially eligible requests, got %', v_eligible; END IF;

  v_result := public.submit_urbanleads_buyer_request('{"dedupe_key":"revoked-dedupe"}'::jsonb);
  IF coalesce((v_result->>'duplicate')::boolean,false) IS NOT TRUE THEN
    RAISE EXCEPTION 'Expected duplicate submission path';
  END IF;

  v_result := public.revoke_urbanleads_buyer_request_consent(
    '20000000-0000-0000-0000-000000000002','support-agent-42','support_verified',
    'Buyer identity verified and requested withdrawal'
  );
  IF coalesce((v_result->>'revoked')::boolean,false) IS NOT TRUE THEN
    RAISE EXCEPTION 'Verified support revocation failed: %', v_result;
  END IF;

  v_result := public.revoke_urbanleads_buyer_request_consent(
    '20000000-0000-0000-0000-000000000002','support-agent-42','support_verified',
    'Buyer identity verified and requested withdrawal'
  );
  IF coalesce((v_result->>'already_revoked')::boolean,false) IS NOT TRUE THEN
    RAISE EXCEPTION 'Revocation retry was not idempotent: %', v_result;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.urbanleads_buyer_requests
    WHERE id='20000000-0000-0000-0000-000000000002'
      AND consent_revoked_at IS NOT NULL
      AND consent_revoked_by='support-agent-42'
      AND consent_revocation_source='support_verified'
  ) THEN RAISE EXCEPTION 'Revocation audit fields missing'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.leads
    WHERE id='30000000-0000-0000-0000-000000000002'
      AND phone IS NULL AND email IS NULL
      AND qualification_status='Consent revoked'
  ) THEN RAISE EXCEPTION 'Revoked CRM lead was not made non-contactable'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.leadpilot_followups
    WHERE lead_id='30000000-0000-0000-0000-000000000002' AND completed_at IS NOT NULL
  ) THEN RAISE EXCEPTION 'Revoked follow-up was not cancelled'; END IF;

  SELECT count(*) INTO v_revoked_notification
  FROM public.leadpilot_notifications
  WHERE lead_id='30000000-0000-0000-0000-000000000002';
  IF v_revoked_notification <> 0 THEN RAISE EXCEPTION 'Revoked notification remains visible'; END IF;

  v_result := public.match_pending_urbanleads_buyer_requests(50);
  v_eligible := (v_result->>'eligible_requests')::integer;
  IF v_eligible <> 1 THEN RAISE EXCEPTION 'Revoked request remained eligible for pending matching'; END IF;

  v_result := public.submit_urbanleads_buyer_request('{"dedupe_key":"revoked-dedupe"}'::jsonb);
  IF coalesce((v_result->>'consent_revoked')::boolean,false) IS NOT TRUE
    OR coalesce((v_result->>'success')::boolean,true) IS NOT FALSE THEN
    RAISE EXCEPTION 'Submit retry did not fail closed after revocation: %', v_result;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.leads
    WHERE id='30000000-0000-0000-0000-000000000001'
      AND qualification_status='Unreviewed'
      AND message='Need modular kitchen installation for 2BHK apartment'
  ) THEN RAISE EXCEPTION 'Active lead review state or exact buyer intent changed'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.leadpilot_followups
    WHERE lead_id='30000000-0000-0000-0000-000000000001' AND completed_at IS NULL
  ) THEN RAISE EXCEPTION 'Active lead handoff follow-up was unexpectedly changed'; END IF;

  IF has_function_privilege('anon',
    'public.revoke_urbanleads_buyer_request_consent(uuid,text,text,text)','EXECUTE')
    OR has_function_privilege('authenticated',
    'public.revoke_urbanleads_buyer_request_consent(uuid,text,text,text)','EXECUTE')
    OR NOT has_function_privilege('service_role',
    'public.revoke_urbanleads_buyer_request_consent(uuid,text,text,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Consent revocation RPC execution grants are not service-role-only';
  END IF;
END
$tests$;

-- Owner A must see only Owner A's notification, not Owner B's.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',false);
DO $owner_scope$
BEGIN
  IF (SELECT count(*) FROM public.leadpilot_notifications
      WHERE business_id='10000000-0000-0000-0000-000000000002') <> 0 THEN
    RAISE EXCEPTION 'Owner A can read Owner B notifications';
  END IF;
  IF (SELECT count(*) FROM public.leadpilot_notifications
      WHERE business_id='10000000-0000-0000-0000-000000000001') <> 1 THEN
    RAISE EXCEPTION 'Owner A cannot read their own notification';
  END IF;
END
$owner_scope$;
RESET ROLE;
