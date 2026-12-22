-- Buyer OTP challenge persistence. Feature-branch migration; apply only in isolated CI until separately reviewed.
CREATE TABLE IF NOT EXISTS public.urbanleads_buyer_otp_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_kind text NOT NULL CHECK (channel_kind IN ('email','phone')),
  channel_hash text NOT NULL CHECK (channel_hash ~ '^[0-9a-f]{64}$'),
  code_hash text NOT NULL CHECK (code_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz NOT NULL,
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count BETWEEN 0 AND 5),
  consumed_at timestamptz,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (verified_at IS NULL OR consumed_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS urbanleads_buyer_otp_channel_created_idx
  ON public.urbanleads_buyer_otp_challenges (channel_hash, created_at DESC);

ALTER TABLE public.urbanleads_buyer_otp_challenges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.urbanleads_buyer_otp_challenges FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.urbanleads_buyer_otp_challenges FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.urbanleads_buyer_otp_challenges FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT SELECT, INSERT, UPDATE ON public.urbanleads_buyer_otp_challenges TO service_role;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.create_urbanleads_buyer_otp_challenge(
  p_challenge_id uuid,
  p_channel_kind text,
  p_channel_hash text,
  p_code_hash text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_id uuid;
BEGIN
  IF p_challenge_id IS NULL OR p_channel_kind IS NULL OR p_channel_hash IS NULL OR p_code_hash IS NULL
     OR p_channel_kind NOT IN ('email','phone')
     OR p_channel_hash !~ '^[0-9a-f]{64}$'
     OR p_code_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Invalid OTP challenge input';
  END IF;
  -- Serialize issuance per channel and enforce a DB-side cooldown/rate cap.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_channel_hash, 0));
  IF (SELECT count(*) FROM public.urbanleads_buyer_otp_challenges
      WHERE channel_hash = p_channel_hash AND created_at > now() - interval '30 minutes') >= 3 THEN
    RAISE EXCEPTION 'OTP issuance rate limit exceeded';
  END IF;
  INSERT INTO public.urbanleads_buyer_otp_challenges
    (id,channel_kind,channel_hash,code_hash,expires_at)
  VALUES (p_challenge_id,p_channel_kind,p_channel_hash,p_code_hash,now() + interval '10 minutes')
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.verify_urbanleads_buyer_otp_challenge(
  p_challenge_id uuid,
  p_channel_hash text,
  p_candidate_hash text
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_attempts integer; v_verified boolean; v_status text;
BEGIN
  IF p_channel_hash !~ '^[0-9a-f]{64}$' OR p_candidate_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN 'invalid';
  END IF;
  UPDATE public.urbanleads_buyer_otp_challenges
     SET attempt_count = attempt_count + 1,
         consumed_at = CASE WHEN code_hash = p_candidate_hash THEN now() ELSE consumed_at END,
         verified_at = CASE WHEN code_hash = p_candidate_hash THEN now() ELSE verified_at END
   WHERE id = p_challenge_id
     AND channel_hash = p_channel_hash
     AND consumed_at IS NULL
     AND expires_at > now()
     AND attempt_count < 5
   RETURNING attempt_count, (code_hash = p_candidate_hash)
        INTO v_attempts, v_verified;
  IF FOUND THEN
    IF v_verified THEN RETURN 'verified'; END IF;
    IF v_attempts >= 5 THEN RETURN 'locked'; END IF;
    RETURN 'invalid';
  END IF;
  SELECT CASE
    WHEN consumed_at IS NOT NULL THEN 'consumed'
    WHEN expires_at <= now() THEN 'expired'
    WHEN attempt_count >= 5 THEN 'locked'
    ELSE 'invalid'
  END INTO STRICT v_status
  FROM public.urbanleads_buyer_otp_challenges
  WHERE id = p_challenge_id AND channel_hash = p_channel_hash;
  RETURN v_status;
EXCEPTION WHEN NO_DATA_FOUND THEN
  RETURN 'invalid';
END;
$$;

REVOKE ALL ON FUNCTION public.create_urbanleads_buyer_otp_challenge(uuid,text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.verify_urbanleads_buyer_otp_challenge(uuid,text,text) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.create_urbanleads_buyer_otp_challenge(uuid,text,text,text) TO service_role;
    GRANT EXECUTE ON FUNCTION public.verify_urbanleads_buyer_otp_challenge(uuid,text,text) TO service_role;
  END IF;
END $$;
