-- Isolated tests for buyer OTP persistence and atomic state transitions.
DO $$
DECLARE
  v_id uuid;
  v_status text;
  v_channel text := repeat('a',64);
  v_hash text := repeat('b',64);
  v_wrong text := repeat('c',64);
  v_expired uuid := gen_random_uuid();
  i integer;
BEGIN
  v_id := gen_random_uuid();
  PERFORM public.create_urbanleads_buyer_otp_challenge(v_id,'phone',v_channel,v_hash);

  -- Channel binding prevents a challenge from being verified against another destination.
  v_status := public.verify_urbanleads_buyer_otp_challenge(v_id,repeat('d',64),v_hash);
  IF v_status <> 'invalid' THEN RAISE EXCEPTION 'Wrong channel must fail closed, got %',v_status; END IF;

  -- Each wrong attempt increments atomically; the fifth locks the challenge.
  FOR i IN 1..5 LOOP
    v_status := public.verify_urbanleads_buyer_otp_challenge(v_id,v_channel,v_wrong);
  END LOOP;
  IF v_status <> 'locked' THEN RAISE EXCEPTION 'Fifth invalid attempt must lock, got %',v_status; END IF;
  v_status := public.verify_urbanleads_buyer_otp_challenge(v_id,v_channel,v_hash);
  IF v_status <> 'locked' THEN RAISE EXCEPTION 'Locked challenge accepted a correct code, got %',v_status; END IF;

  -- Correct verification consumes the challenge; replay cannot verify again.
  v_id := gen_random_uuid();
  PERFORM public.create_urbanleads_buyer_otp_challenge(v_id,'email',v_channel,v_hash);
  v_status := public.verify_urbanleads_buyer_otp_challenge(v_id,v_channel,v_hash);
  IF v_status <> 'verified' THEN RAISE EXCEPTION 'Expected verified, got %',v_status; END IF;
  v_status := public.verify_urbanleads_buyer_otp_challenge(v_id,v_channel,v_hash);
  IF v_status <> 'consumed' THEN RAISE EXCEPTION 'Replay must be rejected as consumed, got %',v_status; END IF;

  -- Issuance is serialized per channel and capped at three per 30 minutes.
  FOR i IN 1..3 LOOP
    PERFORM public.create_urbanleads_buyer_otp_challenge(gen_random_uuid(),'phone',repeat('e',64),v_hash);
  END LOOP;
  BEGIN
    PERFORM public.create_urbanleads_buyer_otp_challenge(gen_random_uuid(),'phone',repeat('e',64),v_hash);
    RAISE EXCEPTION 'Expected per-channel issuance throttle to reject fourth challenge';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'Expected per-channel issuance throttle to reject fourth challenge' THEN RAISE; END IF;
    IF SQLERRM NOT LIKE '%rate limit exceeded%' THEN RAISE; END IF;
  END;

  -- Expiry is checked by the database clock and cannot be bypassed by callers.
  INSERT INTO public.urbanleads_buyer_otp_challenges
    (id,channel_kind,channel_hash,code_hash,expires_at)
  VALUES (v_expired,'phone',v_channel,v_hash,now()-interval '1 second');
  v_status := public.verify_urbanleads_buyer_otp_challenge(v_expired,v_channel,v_hash);
  IF v_status <> 'expired' THEN RAISE EXCEPTION 'Expired challenge must be rejected, got %',v_status; END IF;
END $$;
