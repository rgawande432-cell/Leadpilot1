-- Buyer privacy withdrawal: verified-contact intake, operator approval and private revocation worker.
-- Development branch only. Never apply to production without a separate release decision.

ALTER TABLE public.urbanleads_buyer_requests
  ADD COLUMN IF NOT EXISTS consent_revoked_at timestamptz,
  ADD COLUMN IF NOT EXISTS consent_revoked_by text,
  ADD COLUMN IF NOT EXISTS consent_revocation_source text,
  ADD COLUMN IF NOT EXISTS consent_revocation_reason text;

ALTER TABLE public.urbanleads_buyer_requests
  ADD CONSTRAINT urbanleads_buyer_request_revocation_audit_check
  CHECK (
    (consent_revoked_at IS NULL AND consent_revoked_by IS NULL
      AND consent_revocation_source IS NULL AND consent_revocation_reason IS NULL)
    OR
    (consent_revoked_at IS NOT NULL
      AND nullif(trim(consent_revoked_by), '') IS NOT NULL
      AND consent_revocation_source IN ('support_verified','privacy_admin')
      AND nullif(trim(consent_revocation_reason), '') IS NOT NULL
      AND length(trim(consent_revocation_reason)) BETWEEN 5 AND 500)
  );

CREATE TABLE public.urbanleads_buyer_request_withdrawal_challenges (
  id uuid PRIMARY KEY,
  request_id uuid NOT NULL REFERENCES public.urbanleads_buyer_requests(id) ON DELETE CASCADE,
  channel_kind text NOT NULL CHECK (channel_kind IN ('phone','email')),
  channel_hash text NOT NULL CHECK (channel_hash ~ '^[0-9a-f]{64}$'),
  code_hash text NOT NULL CHECK (code_hash ~ '^[0-9a-f]{64}$'),
  proof_hash text CHECK (proof_hash IS NULL OR proof_hash ~ '^[0-9a-f]{64}$'),
  proof_expires_at timestamptz,
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count BETWEEN 0 AND 5),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now()+interval '10 minutes',
  verified_at timestamptz,
  consumed_at timestamptz
);
CREATE INDEX urbanleads_withdrawal_challenge_rate_idx
  ON public.urbanleads_buyer_request_withdrawal_challenges(request_id,channel_hash,created_at DESC);

CREATE TABLE public.urbanleads_buyer_request_withdrawal_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  challenge_id uuid NOT NULL UNIQUE REFERENCES public.urbanleads_buyer_request_withdrawal_challenges(id),
  request_id uuid NOT NULL REFERENCES public.urbanleads_buyer_requests(id),
  operator_id text NOT NULL CHECK (length(trim(operator_id)) BETWEEN 1 AND 128),
  source text NOT NULL CHECK (source='privacy_admin'),
  reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 5 AND 500),
  approved_at timestamptz NOT NULL DEFAULT now(),
  consumed_at timestamptz
);

CREATE TABLE public.urbanleads_buyer_request_revocation_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL UNIQUE REFERENCES public.urbanleads_buyer_requests(id),
  revoked_at timestamptz NOT NULL,
  operator_id text NOT NULL,
  source text NOT NULL CHECK (source IN ('support_verified','privacy_admin')),
  reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 5 AND 500)
);

ALTER TABLE public.urbanleads_buyer_request_withdrawal_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.urbanleads_buyer_request_withdrawal_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.urbanleads_buyer_request_revocation_audit ENABLE ROW LEVEL SECURITY;
CREATE POLICY urbanleads_withdrawal_challenges_service_role
 ON public.urbanleads_buyer_request_withdrawal_challenges
 FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY urbanleads_withdrawal_approvals_service_role
 ON public.urbanleads_buyer_request_withdrawal_approvals
 FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY urbanleads_revocation_audit_service_insert
 ON public.urbanleads_buyer_request_revocation_audit
 FOR INSERT TO service_role WITH CHECK (true);
REVOKE ALL ON public.urbanleads_buyer_request_withdrawal_challenges,
  public.urbanleads_buyer_request_withdrawal_approvals,
  public.urbanleads_buyer_request_revocation_audit FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.urbanleads_buyer_request_withdrawal_challenges,
  public.urbanleads_buyer_request_withdrawal_approvals TO service_role;
GRANT SELECT,INSERT ON public.urbanleads_buyer_request_revocation_audit TO service_role;

CREATE OR REPLACE FUNCTION public.prevent_urbanleads_revocation_audit_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $audit$
BEGIN
  IF OLD.request_id IS DISTINCT FROM NEW.request_id
    OR OLD.revoked_at IS DISTINCT FROM NEW.revoked_at
    OR OLD.operator_id IS DISTINCT FROM NEW.operator_id
    OR OLD.source IS DISTINCT FROM NEW.source
    OR OLD.reason IS DISTINCT FROM NEW.reason THEN
    RAISE EXCEPTION 'Buyer revocation audit is immutable';
  END IF;
  RETURN NEW;
END $audit$;
CREATE TRIGGER urbanleads_revocation_audit_immutable
BEFORE UPDATE ON public.urbanleads_buyer_request_revocation_audit
FOR EACH ROW EXECUTE FUNCTION public.prevent_urbanleads_revocation_audit_mutation();

CREATE OR REPLACE FUNCTION public.notify_business_new_lead()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $notification$
BEGIN
 INSERT INTO public.leadpilot_notifications(business_id,lead_id,notification_type,title,message)
 VALUES(
  NEW.business_id,NEW.id,'new_enquiry',
  CASE WHEN NEW.source='UrbanLeads Buyer Request' THEN 'New buyer request' ELSE 'New customer enquiry' END,
  CASE WHEN NEW.source='UrbanLeads Buyer Request'
    THEN 'A buyer request matched your business. Review the full requirement in your UrbanLeads CRM.'
    ELSE left(coalesce(NEW.name,'Customer') || ' submitted an enquiry: ' || coalesce(NEW.message,''),500)
  END
 )
 ON CONFLICT (lead_id,notification_type) WHERE lead_id IS NOT NULL DO NOTHING;
 RETURN NEW;
END $notification$;

CREATE OR REPLACE FUNCTION public.create_urbanleads_buyer_withdrawal_challenge(
 p_request_id uuid,p_challenge_id uuid,p_channel_kind text,p_channel_hash text,p_code_hash text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $create$
DECLARE v_verified_channel text; v_verified_hash text; v_verified_at timestamptz; v_revoked_at timestamptz;
BEGIN
 IF p_request_id IS NULL OR p_challenge_id IS NULL OR p_channel_kind NOT IN ('phone','email')
   OR p_channel_hash !~ '^[0-9a-f]{64}$' OR p_code_hash !~ '^[0-9a-f]{64}$' THEN
   RAISE EXCEPTION 'Invalid withdrawal challenge';
 END IF;
 SELECT contact_verified_channel,contact_verified_hash,contact_verified_at,consent_revoked_at
 INTO v_verified_channel,v_verified_hash,v_verified_at,v_revoked_at
 FROM public.urbanleads_buyer_requests WHERE id=p_request_id FOR UPDATE;
 IF NOT FOUND OR v_verified_at IS NULL OR v_revoked_at IS NOT NULL
   OR v_verified_channel IS DISTINCT FROM p_channel_kind
   OR v_verified_hash IS DISTINCT FROM p_channel_hash THEN
   RAISE EXCEPTION 'Withdrawal challenge unavailable';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_request_id::text || ':' || p_channel_hash,223));
 IF (SELECT count(*) FROM public.urbanleads_buyer_request_withdrawal_challenges
     WHERE request_id=p_request_id AND channel_hash=p_channel_hash
       AND created_at>now()-interval '30 minutes')>=3 THEN
   RAISE EXCEPTION 'Withdrawal challenge rate limit exceeded';
 END IF;
 INSERT INTO public.urbanleads_buyer_request_withdrawal_challenges
 (id,request_id,channel_kind,channel_hash,code_hash)
 VALUES(p_challenge_id,p_request_id,p_channel_kind,p_channel_hash,p_code_hash);
 RETURN p_challenge_id;
END $create$;

CREATE OR REPLACE FUNCTION public.verify_urbanleads_buyer_withdrawal_challenge(
 p_challenge_id uuid,p_request_id uuid,p_channel_hash text,p_candidate_hash text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $verify$
DECLARE v_attempt integer; v_ok boolean;
BEGIN
 IF p_channel_hash !~ '^[0-9a-f]{64}$' OR p_candidate_hash !~ '^[0-9a-f]{64}$' THEN RETURN 'invalid'; END IF;
 UPDATE public.urbanleads_buyer_request_withdrawal_challenges
 SET attempt_count=attempt_count+1,
     verified_at=CASE WHEN code_hash=p_candidate_hash THEN now() ELSE verified_at END,
     expires_at=CASE WHEN code_hash=p_candidate_hash THEN now()+interval '24 hours' ELSE expires_at END
 WHERE id=p_challenge_id AND request_id=p_request_id AND channel_hash=p_channel_hash
   AND consumed_at IS NULL AND verified_at IS NULL AND expires_at>now() AND attempt_count<5
 RETURNING attempt_count,(code_hash=p_candidate_hash) INTO v_attempt,v_ok;
 IF FOUND THEN
  IF v_ok THEN RETURN 'verified'; END IF;
  IF v_attempt>=5 THEN RETURN 'locked'; END IF;
  RETURN 'invalid';
 END IF;
 IF EXISTS(SELECT 1 FROM public.urbanleads_buyer_request_withdrawal_challenges
   WHERE id=p_challenge_id AND request_id=p_request_id AND channel_hash=p_channel_hash
     AND verified_at IS NOT NULL AND code_hash=p_candidate_hash AND consumed_at IS NULL) THEN RETURN 'verified'; END IF;
 IF EXISTS(SELECT 1 FROM public.urbanleads_buyer_request_withdrawal_challenges
   WHERE id=p_challenge_id AND request_id=p_request_id AND channel_hash=p_channel_hash
     AND verified_at IS NOT NULL AND consumed_at IS NULL) THEN RETURN 'invalid'; END IF;
 IF EXISTS(SELECT 1 FROM public.urbanleads_buyer_request_withdrawal_challenges
   WHERE id=p_challenge_id AND request_id=p_request_id AND attempt_count>=5) THEN RETURN 'locked'; END IF;
 RETURN 'invalid';
END $verify$;

CREATE OR REPLACE FUNCTION public.bind_urbanleads_buyer_withdrawal_proof(
 p_challenge_id uuid,p_request_id uuid,p_channel_hash text,p_proof_hash text,p_proof_expires_at timestamptz)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $bind$
BEGIN
 IF p_proof_hash !~ '^[0-9a-f]{64}$' OR p_proof_expires_at<=now()
   OR p_proof_expires_at>now()+interval '5 minutes' THEN RETURN false; END IF;
 UPDATE public.urbanleads_buyer_request_withdrawal_challenges
 SET proof_hash=p_proof_hash,proof_expires_at=p_proof_expires_at
 WHERE id=p_challenge_id AND request_id=p_request_id AND channel_hash=p_channel_hash
   AND verified_at IS NOT NULL AND consumed_at IS NULL AND proof_hash IS NULL AND expires_at>now();
 RETURN FOUND;
END $bind$;

CREATE OR REPLACE FUNCTION public.approve_urbanleads_buyer_withdrawal(
 p_challenge_id uuid,p_operator_id text,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $approve$
DECLARE v_request_id uuid; v_approval_id uuid;
BEGIN
 IF nullif(trim(p_operator_id),'') IS NULL OR length(trim(p_operator_id))>128
   OR length(trim(coalesce(p_reason,''))) NOT BETWEEN 5 AND 500 THEN
   RAISE EXCEPTION 'Invalid trusted operator approval';
 END IF;
 -- Reuse a previously recorded approval so a transient worker failure can be retried
 -- after the buyer proof expires. The caller is still authenticated/allowlisted.
 SELECT id INTO v_approval_id
 FROM public.urbanleads_buyer_request_withdrawal_approvals
 WHERE challenge_id=p_challenge_id;
 IF FOUND THEN RETURN jsonb_build_object('success',true,'approval_id',v_approval_id,'already_approved',true); END IF;
 SELECT request_id INTO v_request_id
 FROM public.urbanleads_buyer_request_withdrawal_challenges
 WHERE id=p_challenge_id AND verified_at IS NOT NULL AND proof_hash IS NOT NULL
   AND proof_expires_at>now() AND expires_at>now() AND consumed_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('success',false,'error','verified_withdrawal_unavailable'); END IF;
 INSERT INTO public.urbanleads_buyer_request_withdrawal_approvals
 (challenge_id,request_id,operator_id,source,reason)
 VALUES(p_challenge_id,v_request_id,trim(p_operator_id),'privacy_admin',trim(p_reason))
 ON CONFLICT(challenge_id) DO NOTHING;
 SELECT id INTO v_approval_id FROM public.urbanleads_buyer_request_withdrawal_approvals
 WHERE challenge_id=p_challenge_id;
 RETURN jsonb_build_object('success',true,'approval_id',v_approval_id);
END $approve$;

CREATE OR REPLACE FUNCTION public.revoke_urbanleads_buyer_request_consent(
 p_request_id uuid,p_verified_actor text,p_source text,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $revoke$
DECLARE v_request_id uuid; v_revoked_at timestamptz;
BEGIN
 IF current_user NOT IN ('service_role','postgres') THEN
  RAISE EXCEPTION 'Consent revocation requires private service authority' USING ERRCODE='42501';
 END IF;
 IF p_request_id IS NULL OR nullif(trim(p_verified_actor),'') IS NULL
   OR length(trim(p_verified_actor))>128 OR p_source NOT IN ('support_verified','privacy_admin')
   OR length(trim(coalesce(p_reason,''))) NOT BETWEEN 5 AND 500 THEN
  RAISE EXCEPTION 'Invalid revocation audit details';
 END IF;
 SELECT id,consent_revoked_at INTO v_request_id,v_revoked_at
 FROM public.urbanleads_buyer_requests WHERE id=p_request_id FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('success',false,'not_found',true); END IF;
 IF v_revoked_at IS NOT NULL THEN RETURN jsonb_build_object('success',true,'already_revoked',true); END IF;
 UPDATE public.urbanleads_buyer_requests
 SET consent_revoked_at=now(),consent_revoked_by=trim(p_verified_actor),
     consent_revocation_source=p_source,consent_revocation_reason=trim(p_reason)
 WHERE id=p_request_id AND consent_revoked_at IS NULL;
 INSERT INTO public.urbanleads_buyer_request_revocation_audit(request_id,revoked_at,operator_id,source,reason)
 SELECT id,consent_revoked_at,consent_revoked_by,consent_revocation_source,consent_revocation_reason
 FROM public.urbanleads_buyer_requests WHERE id=p_request_id
 ON CONFLICT(request_id) DO NOTHING;
 UPDATE public.leads l SET phone=NULL,email=NULL,qualification_status='Consent revoked',
  qualification_notes=left(concat_ws(E'\\n',nullif(l.qualification_notes,''),'Buyer consent revoked; do not contact.'),1000)
 FROM public.urbanleads_buyer_request_matches m
 WHERE m.request_id=p_request_id AND l.id=m.lead_id;
 UPDATE public.leadpilot_followups f
 SET completed_at=coalesce(f.completed_at,now()),note='Cancelled because buyer consent was revoked.'
 FROM public.urbanleads_buyer_request_matches m
 WHERE m.request_id=p_request_id AND f.lead_id=m.lead_id AND f.completed_at IS NULL;
 DELETE FROM public.leadpilot_notifications n USING public.urbanleads_buyer_request_matches m
 WHERE m.request_id=p_request_id AND n.lead_id=m.lead_id AND n.notification_type='new_enquiry';
 RETURN jsonb_build_object('success',true,'revoked',true);
END $revoke$;

CREATE OR REPLACE FUNCTION public.apply_urbanleads_buyer_withdrawal_approval(p_approval_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $worker$
DECLARE v_approval public.urbanleads_buyer_request_withdrawal_approvals%ROWTYPE; v_result jsonb;
BEGIN
 IF current_user NOT IN ('service_role','postgres') THEN
  RAISE EXCEPTION 'Private revocation worker required' USING ERRCODE='42501';
 END IF;
 SELECT * INTO v_approval FROM public.urbanleads_buyer_request_withdrawal_approvals
 WHERE id=p_approval_id FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('success',false,'not_found',true); END IF;
 IF v_approval.consumed_at IS NOT NULL THEN RETURN jsonb_build_object('success',true,'already_applied',true); END IF;
 v_result:=public.revoke_urbanleads_buyer_request_consent(
  v_approval.request_id,v_approval.operator_id,v_approval.source,v_approval.reason);
 IF coalesce((v_result->>'success')::boolean,false)=false THEN RETURN v_result; END IF;
 UPDATE public.urbanleads_buyer_request_withdrawal_approvals SET consumed_at=now() WHERE id=p_approval_id;
 UPDATE public.urbanleads_buyer_request_withdrawal_challenges
 SET consumed_at=now() WHERE id=v_approval.challenge_id AND consumed_at IS NULL;
 RETURN v_result;
END $worker$;

REVOKE ALL ON FUNCTION public.create_urbanleads_buyer_withdrawal_challenge(uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.verify_urbanleads_buyer_withdrawal_challenge(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.bind_urbanleads_buyer_withdrawal_proof(uuid,uuid,text,text,timestamptz) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.approve_urbanleads_buyer_withdrawal(uuid,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.revoke_urbanleads_buyer_request_consent(uuid,text,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.apply_urbanleads_buyer_withdrawal_approval(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_urbanleads_buyer_withdrawal_challenge(uuid,uuid,text,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.verify_urbanleads_buyer_withdrawal_challenge(uuid,uuid,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.bind_urbanleads_buyer_withdrawal_proof(uuid,uuid,text,text,timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.approve_urbanleads_buyer_withdrawal(uuid,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.revoke_urbanleads_buyer_request_consent(uuid,text,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.apply_urbanleads_buyer_withdrawal_approval(uuid) TO service_role;

-- The pending matcher and revoker serialize on the buyer-request row. A matcher
-- already holding the row finishes first; revocation then cleans its leads.
-- If revocation holds it first, SKIP LOCKED skips it and the NULL predicate
-- excludes it on the next pass.
DO $matcher_patch$
DECLARE v_definition text; v_old text:='r.consent_text IS NOT NULL'; v_new text:='r.consent_text IS NOT NULL AND r.consent_revoked_at IS NULL';
BEGIN
 SELECT pg_get_functiondef('public.match_pending_urbanleads_buyer_requests(integer)'::regprocedure) INTO v_definition;
 IF position(v_old IN v_definition)=0 THEN
  IF position('r.consent_revoked_at IS NULL' IN v_definition)>0 THEN RETURN; END IF;
  RAISE EXCEPTION 'Pending matcher consent predicate not found; refusing revocation patch';
 END IF;
 EXECUTE replace(v_definition,v_old,v_new);
END $matcher_patch$;

-- Guard duplicate retries. Lock the existing request before reading revocation
-- state, so a retry cannot race past a concurrent withdrawal.
DO $submit_patch$
DECLARE v_definition text; v_old text; v_new text; v_old2 text; v_new2 text; v_select_old text; v_select_new text;
BEGIN
 SELECT pg_get_functiondef('public.submit_urbanleads_buyer_request(jsonb)'::regprocedure) INTO v_definition;
 v_old := $old$  if exists (
    select 1 from public.urbanleads_buyer_request_attempts where dedupe_key = v_dedupe_key
  ) or exists (
    select 1 from public.urbanleads_buyer_requests where dedupe_key = v_dedupe_key
  ) then
    return jsonb_build_object('success', true, 'duplicate', true, 'matched_business_count', 0);
  end if;$old$;
 v_new := $new$  if exists (
    select 1 from public.urbanleads_buyer_request_attempts where dedupe_key = v_dedupe_key
  ) or exists (
    select 1 from public.urbanleads_buyer_requests where dedupe_key = v_dedupe_key
  ) then
    select r.id into v_request_id from public.urbanleads_buyer_requests r
    where r.dedupe_key = v_dedupe_key for update;
    if v_request_id is not null and exists (
      select 1 from public.urbanleads_buyer_requests r
      where r.id=v_request_id and r.consent_revoked_at is not null
    ) then
      return jsonb_build_object('success',false,'duplicate',true,'consent_revoked',true,
        'matched_business_count',0,'pending_match',false);
    end if;
    if v_request_id is not null then
      select count(*) into v_count from public.urbanleads_buyer_request_matches m where m.request_id=v_request_id;
      return jsonb_build_object('success',true,'duplicate',true,'request_id',v_request_id,
        'matched_business_count',coalesce(v_count,0),'pending_match',coalesce(v_count,0)<5);
    end if;
    return jsonb_build_object('success',true,'duplicate',true,'matched_business_count',0);
  end if;$new$;
 v_select_old := $selectold$    from public.urbanleads_buyer_requests r
    where r.dedupe_key = v_dedupe_key
    limit 1;$selectold$;
 v_select_new := $selectnew$    from public.urbanleads_buyer_requests r
    where r.dedupe_key = v_dedupe_key
    limit 1 FOR UPDATE OF r;$selectnew$;
 v_old2 := $old2$    return jsonb_build_object(
      'success', true,
      'duplicate', true,
      'request_id', v_request_id,
      'matched_business_count', coalesce(v_count, 0),
      'pending_match', v_request_id is not null and coalesce(v_count, 0) < 5
    );$old2$;
 v_new2 := $new2$    IF v_request_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.urbanleads_buyer_requests r
      WHERE r.id=v_request_id AND r.consent_revoked_at IS NOT NULL
    ) THEN
      RETURN jsonb_build_object('success',false,'duplicate',true,'consent_revoked',true,
        'matched_business_count',0,'pending_match',false);
    END IF;
    return jsonb_build_object(
      'success', true,
      'duplicate', true,
      'request_id', v_request_id,
      'matched_business_count', coalesce(v_count, 0),
      'pending_match', v_request_id is not null and coalesce(v_count, 0) < 5
    );$new2$;
 IF position(v_old IN v_definition)>0 THEN
  v_definition:=replace(v_definition,v_old,v_new);
 ELSIF position(v_old2 IN v_definition)>0 THEN
  v_definition:=replace(v_definition,v_select_old,v_select_new);
  v_definition:=replace(v_definition,v_old2,v_new2);
 ELSIF position('consent_revoked' IN v_definition)=0 THEN
  RAISE EXCEPTION 'Buyer duplicate branch not recognized; refusing revocation patch';
 END IF;
 EXECUTE v_definition;
END $submit_patch$;
