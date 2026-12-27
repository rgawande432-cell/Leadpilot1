-- Feature-branch only: require verified contact proof before buyer-request promotion.
ALTER TABLE public.urbanleads_buyer_otp_challenges
  ADD COLUMN IF NOT EXISTS submission_consumed_at timestamptz;

ALTER TABLE public.urbanleads_buyer_requests
  ADD COLUMN IF NOT EXISTS preferred_contact_method text NOT NULL DEFAULT 'no_preference';
ALTER TABLE public.urbanleads_buyer_requests
  DROP CONSTRAINT IF EXISTS urbanleads_buyer_requests_preferred_contact_method_check;
ALTER TABLE public.urbanleads_buyer_requests
  ADD CONSTRAINT urbanleads_buyer_requests_preferred_contact_method_check
  CHECK (preferred_contact_method IN ('phone_call','whatsapp','email','no_preference'));

ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS preferred_contact_method text NOT NULL DEFAULT 'no_preference';
ALTER TABLE public.leads
  DROP CONSTRAINT IF EXISTS leads_preferred_contact_method_check;
ALTER TABLE public.leads
  ADD CONSTRAINT leads_preferred_contact_method_check
  CHECK (preferred_contact_method IN ('phone_call','whatsapp','email','no_preference'));

CREATE OR REPLACE FUNCTION public.set_urbanleads_buyer_request_contact_preference()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE v_preference text;
BEGIN
  v_preference := current_setting('urbanleads.preferred_contact_method', true);
  IF v_preference IN ('phone_call','whatsapp','email','no_preference') THEN
    NEW.preferred_contact_method := v_preference;
  ELSIF NEW.preferred_contact_method IS NULL THEN
    NEW.preferred_contact_method := 'no_preference';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS urbanleads_buyer_request_contact_preference ON public.urbanleads_buyer_requests;
CREATE TRIGGER urbanleads_buyer_request_contact_preference
BEFORE INSERT ON public.urbanleads_buyer_requests
FOR EACH ROW EXECUTE FUNCTION public.set_urbanleads_buyer_request_contact_preference();

CREATE OR REPLACE FUNCTION public.sync_urbanleads_buyer_contact_preference()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  IF TG_TABLE_NAME = 'urbanleads_buyer_requests' THEN
    UPDATE public.leads l SET preferred_contact_method = NEW.preferred_contact_method
      FROM public.urbanleads_buyer_request_matches m
     WHERE m.request_id = NEW.id AND m.lead_id = l.id;
  ELSE
    UPDATE public.leads l SET preferred_contact_method = r.preferred_contact_method
      FROM public.urbanleads_buyer_requests r
     WHERE r.id = NEW.request_id AND l.id = NEW.lead_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS urbanleads_sync_buyer_contact_preference ON public.urbanleads_buyer_requests;
CREATE TRIGGER urbanleads_sync_buyer_contact_preference
AFTER UPDATE OF preferred_contact_method ON public.urbanleads_buyer_requests
FOR EACH ROW WHEN (OLD.preferred_contact_method IS DISTINCT FROM NEW.preferred_contact_method)
EXECUTE FUNCTION public.sync_urbanleads_buyer_contact_preference();

DROP TRIGGER IF EXISTS urbanleads_copy_buyer_contact_preference_to_lead ON public.urbanleads_buyer_request_matches;
CREATE TRIGGER urbanleads_copy_buyer_contact_preference_to_lead
AFTER INSERT ON public.urbanleads_buyer_request_matches
FOR EACH ROW EXECUTE FUNCTION public.sync_urbanleads_buyer_contact_preference();

CREATE OR REPLACE FUNCTION public.submit_urbanleads_buyer_request_verified(
  p_payload jsonb, p_challenge_id uuid, p_channel_hash text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  v_preference text := coalesce(p_payload->>'preferred_contact_method','no_preference');
BEGIN
  IF v_preference NOT IN ('phone_call','whatsapp','email','no_preference') THEN
    RAISE EXCEPTION 'Invalid buyer contact preference';
  END IF;
  IF p_challenge_id IS NULL OR p_channel_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Verified buyer contact proof is required';
  END IF;
  -- The row lock and proof transition share a transaction with the existing submit RPC.
  UPDATE public.urbanleads_buyer_otp_challenges
     SET submission_consumed_at = now()
   WHERE id = p_challenge_id AND channel_hash = p_channel_hash
     AND verified_at IS NOT NULL AND consumed_at IS NOT NULL
     AND submission_consumed_at IS NULL AND expires_at > now();
  IF NOT FOUND THEN RAISE EXCEPTION 'OTP proof missing, expired, or already used'; END IF;
  PERFORM set_config('urbanleads.preferred_contact_method', v_preference, true);
  RETURN public.submit_urbanleads_buyer_request(p_payload);
END;
$$;

-- Browser roles cannot bypass the OTP-gated wrapper by calling the legacy RPC.
REVOKE ALL ON FUNCTION public.submit_urbanleads_buyer_request(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.submit_urbanleads_buyer_request(jsonb) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_urbanleads_buyer_request(jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.submit_urbanleads_buyer_request_verified(jsonb,uuid,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.submit_urbanleads_buyer_request_verified(jsonb,uuid,text) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_urbanleads_buyer_request_verified(jsonb,uuid,text) TO service_role;

REVOKE ALL ON FUNCTION public.set_urbanleads_buyer_request_contact_preference() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_urbanleads_buyer_contact_preference() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_urbanleads_buyer_request_contact_preference() TO service_role;
GRANT EXECUTE ON FUNCTION public.sync_urbanleads_buyer_contact_preference() TO service_role;

COMMENT ON COLUMN public.urbanleads_buyer_requests.preferred_contact_method IS
'Explicit buyer-selected response channel; no preference is inferred from phone or email.';
COMMENT ON COLUMN public.leads.preferred_contact_method IS
'Buyer-selected response channel copied from an explicitly consented, OTP-verified buyer request.';
