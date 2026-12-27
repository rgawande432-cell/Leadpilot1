-- Request-bound buyer OTP proof. Development branch only; apply in isolated CI.
CREATE TABLE IF NOT EXISTS public.urbanleads_buyer_request_drafts (
  id uuid PRIMARY KEY,
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload)='object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now()+interval '30 minutes',
  submitted_at timestamptz
);
CREATE TABLE IF NOT EXISTS public.urbanleads_buyer_request_otp_challenges (
  id uuid PRIMARY KEY,
  draft_id uuid NOT NULL REFERENCES public.urbanleads_buyer_request_drafts(id) ON DELETE CASCADE,
  channel_kind text NOT NULL CHECK (channel_kind IN ('email','phone')),
  channel_hash text NOT NULL CHECK (channel_hash ~ '^[0-9a-f]{64}$'),
  code_hash text NOT NULL CHECK (code_hash ~ '^[0-9a-f]{64}$'),
  proof_hash text CHECK (proof_hash IS NULL OR proof_hash ~ '^[0-9a-f]{64}$'),
  proof_expires_at timestamptz,
  expires_at timestamptz NOT NULL,
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count BETWEEN 0 AND 5),
  verified_at timestamptz,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(draft_id,id)
);
CREATE INDEX IF NOT EXISTS urbanleads_buyer_request_otp_rate_idx
  ON public.urbanleads_buyer_request_otp_challenges(channel_hash,created_at DESC);
ALTER TABLE public.urbanleads_buyer_requests
  ADD COLUMN IF NOT EXISTS contact_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS contact_verified_channel text,
  ADD COLUMN IF NOT EXISTS contact_verified_hash text;
ALTER TABLE public.urbanleads_buyer_requests
  ADD CONSTRAINT urbanleads_buyer_requests_verified_channel_check
  CHECK (contact_verified_channel IS NULL OR contact_verified_channel IN ('phone','email'));
ALTER TABLE public.urbanleads_buyer_request_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.urbanleads_buyer_request_otp_challenges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.urbanleads_buyer_request_drafts, public.urbanleads_buyer_request_otp_challenges FROM PUBLIC, anon, authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.urbanleads_buyer_request_drafts TO service_role;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.urbanleads_buyer_request_otp_challenges TO service_role;

CREATE OR REPLACE FUNCTION public.create_urbanleads_buyer_request_draft(p_id uuid,p_payload jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF p_id IS NULL OR jsonb_typeof(p_payload)<>'object'
   OR nullif(trim(p_payload->>'phone'),'') IS NULL AND nullif(trim(p_payload->>'email'),'') IS NULL
 THEN RAISE EXCEPTION 'Invalid buyer request draft'; END IF;
 INSERT INTO public.urbanleads_buyer_request_drafts(id,payload) VALUES(p_id,p_payload);
 RETURN p_id;
END $$;

CREATE OR REPLACE FUNCTION public.create_urbanleads_buyer_request_otp(
 p_id uuid,p_draft_id uuid,p_channel_kind text,p_channel_hash text,p_code_hash text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $otp$
DECLARE
 v_payload jsonb;
 v_expected_channel_hash text;
BEGIN
 IF p_id IS NULL OR p_channel_kind NOT IN ('email','phone')
   OR p_channel_hash !~ '^[0-9a-f]{64}$' OR p_code_hash !~ '^[0-9a-f]{64}$'
 THEN RAISE EXCEPTION 'Invalid OTP challenge'; END IF;
 SELECT d.payload INTO v_payload FROM public.urbanleads_buyer_request_drafts d
 WHERE d.id=p_draft_id AND d.submitted_at IS NULL AND d.expires_at>now() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Draft unavailable'; END IF;
 v_expected_channel_hash:=coalesce(v_payload->>'otp_channel_hash','');
 IF (v_payload->>'otp_channel_kind') IS DISTINCT FROM p_channel_kind
    OR v_expected_channel_hash IS DISTINCT FROM p_channel_hash THEN
   RAISE EXCEPTION 'Challenge contact must match draft contact';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_channel_hash,224));
 IF (SELECT count(*) FROM public.urbanleads_buyer_request_otp_challenges
     WHERE channel_hash=p_channel_hash AND created_at>now()-interval '30 minutes')>=3
 THEN RAISE EXCEPTION 'OTP rate limit exceeded'; END IF;
 INSERT INTO public.urbanleads_buyer_request_otp_challenges
 (id,draft_id,channel_kind,channel_hash,code_hash,expires_at)
 VALUES(p_id,p_draft_id,p_channel_kind,p_channel_hash,p_code_hash,now()+interval '10 minutes');
 RETURN p_id;
END $otp$;

CREATE OR REPLACE FUNCTION public.verify_urbanleads_buyer_request_otp(
 p_id uuid,p_draft_id uuid,p_channel_hash text,p_candidate_hash text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_attempt integer; v_ok boolean;
BEGIN
 IF p_channel_hash !~ '^[0-9a-f]{64}$' OR p_candidate_hash !~ '^[0-9a-f]{64}$' THEN RETURN 'invalid'; END IF;
 UPDATE public.urbanleads_buyer_request_otp_challenges
 SET attempt_count=attempt_count+1,
     verified_at=CASE WHEN code_hash=p_candidate_hash THEN now() ELSE verified_at END
 WHERE id=p_id AND draft_id=p_draft_id AND channel_hash=p_channel_hash
   AND consumed_at IS NULL AND verified_at IS NULL AND expires_at>now() AND attempt_count<5
 RETURNING attempt_count,(code_hash=p_candidate_hash) INTO v_attempt,v_ok;
 IF FOUND THEN
   IF v_ok THEN RETURN 'verified'; END IF;
   IF v_attempt>=5 THEN RETURN 'locked'; END IF;
   RETURN 'invalid';
 END IF;
 IF EXISTS(SELECT 1 FROM public.urbanleads_buyer_request_otp_challenges
   WHERE id=p_id AND draft_id=p_draft_id AND channel_hash=p_channel_hash
     AND verified_at IS NOT NULL AND code_hash=p_candidate_hash AND consumed_at IS NULL) THEN RETURN 'verified'; END IF;
 IF EXISTS(SELECT 1 FROM public.urbanleads_buyer_request_otp_challenges
   WHERE id=p_id AND draft_id=p_draft_id AND channel_hash=p_channel_hash
     AND verified_at IS NOT NULL AND consumed_at IS NULL) THEN RETURN 'invalid'; END IF;
 IF EXISTS(SELECT 1 FROM public.urbanleads_buyer_request_otp_challenges WHERE id=p_id AND draft_id=p_draft_id AND expires_at<=now()) THEN RETURN 'expired'; END IF;
 IF EXISTS(SELECT 1 FROM public.urbanleads_buyer_request_otp_challenges WHERE id=p_id AND draft_id=p_draft_id AND attempt_count>=5) THEN RETURN 'locked'; END IF;
 RETURN 'invalid';
END $$;

CREATE OR REPLACE FUNCTION public.bind_urbanleads_buyer_request_otp_proof(
 p_id uuid,p_draft_id uuid,p_channel_hash text,p_proof_hash text,p_proof_expires_at timestamptz)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF p_proof_hash !~ '^[0-9a-f]{64}$' OR p_proof_expires_at<=now()
   OR p_proof_expires_at>now()+interval '5 minutes' THEN RETURN false; END IF;
 UPDATE public.urbanleads_buyer_request_otp_challenges
 SET proof_hash=p_proof_hash,proof_expires_at=p_proof_expires_at
 WHERE id=p_id AND draft_id=p_draft_id AND channel_hash=p_channel_hash
   AND verified_at IS NOT NULL AND consumed_at IS NULL AND proof_hash IS NULL AND expires_at>now();
 RETURN FOUND;
END $$;

CREATE OR REPLACE FUNCTION public.consume_urbanleads_buyer_request_otp_proof(
 p_id uuid,p_draft_id uuid,p_proof_hash text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $consume$
DECLARE v_payload jsonb; v_result jsonb; v_channel_kind text; v_channel_hash text; v_request_id uuid;
BEGIN
 SELECT d.payload INTO v_payload FROM public.urbanleads_buyer_request_drafts d
 WHERE d.id=p_draft_id AND d.submitted_at IS NULL AND d.expires_at>now() FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('success',false,'error','draft_unavailable'); END IF;
 SELECT c.channel_kind,c.channel_hash INTO v_channel_kind,v_channel_hash
 FROM public.urbanleads_buyer_request_otp_challenges c
 WHERE c.id=p_id AND c.draft_id=p_draft_id AND c.proof_hash=p_proof_hash
   AND c.proof_expires_at>now() AND c.verified_at IS NOT NULL AND c.consumed_at IS NULL
 FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('success',false,'error','proof_invalid_or_consumed'); END IF;
 v_result:=public.submit_urbanleads_buyer_request(v_payload);
 IF coalesce((v_result->>'rate_limited')::boolean,false) THEN
   RETURN v_result;
 END IF;
 IF coalesce((v_result->>'success')::boolean,false)=false THEN
   RAISE EXCEPTION 'Buyer request submission failed';
 END IF;
 v_request_id:=nullif(v_result->>'request_id','')::uuid;
 IF v_request_id IS NULL THEN RAISE EXCEPTION 'Buyer request ID missing after verified submission'; END IF;
 UPDATE public.urbanleads_buyer_requests
 SET contact_verified_at=now(),contact_verified_channel=v_channel_kind,contact_verified_hash=v_channel_hash
 WHERE id=v_request_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Verified buyer request record missing'; END IF;
 UPDATE public.urbanleads_buyer_request_otp_challenges
 SET consumed_at=now()
 WHERE id=p_id AND draft_id=p_draft_id AND proof_hash=p_proof_hash AND consumed_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'OTP proof consumption race'; END IF;
 UPDATE public.urbanleads_buyer_request_drafts SET submitted_at=now() WHERE id=p_draft_id;
 RETURN v_result;
END $consume$;

REVOKE ALL ON FUNCTION public.create_urbanleads_buyer_request_draft(uuid,jsonb) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.create_urbanleads_buyer_request_otp(uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.verify_urbanleads_buyer_request_otp(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.bind_urbanleads_buyer_request_otp_proof(uuid,uuid,text,text,timestamptz) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.consume_urbanleads_buyer_request_otp_proof(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_urbanleads_buyer_request_draft(uuid,jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.create_urbanleads_buyer_request_otp(uuid,uuid,text,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.verify_urbanleads_buyer_request_otp(uuid,uuid,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.bind_urbanleads_buyer_request_otp_proof(uuid,uuid,text,text,timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.consume_urbanleads_buyer_request_otp_proof(uuid,uuid,text) TO service_role;

-- The legacy submission RPC must not remain a public bypass around OTP proof consumption.
REVOKE ALL ON FUNCTION public.submit_urbanleads_buyer_request(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.submit_urbanleads_buyer_request(jsonb) TO service_role;
