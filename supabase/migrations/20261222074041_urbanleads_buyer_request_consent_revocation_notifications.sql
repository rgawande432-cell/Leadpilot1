-- Buyer-request consent revocation and transactional notification hardening.
-- This migration is branch-only until explicitly approved for production.

ALTER TABLE public.urbanleads_buyer_requests
  ADD COLUMN IF NOT EXISTS consent_revoked_at timestamptz,
  ADD COLUMN IF NOT EXISTS consent_revoked_by text,
  ADD COLUMN IF NOT EXISTS consent_revocation_source text,
  ADD COLUMN IF NOT EXISTS consent_revocation_reason text;

DO $constraint$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.urbanleads_buyer_requests'::regclass
      AND conname = 'urbanleads_buyer_request_revocation_audit_check'
  ) THEN
    ALTER TABLE public.urbanleads_buyer_requests
      ADD CONSTRAINT urbanleads_buyer_request_revocation_audit_check
      CHECK (
        (consent_revoked_at IS NULL AND consent_revoked_by IS NULL
          AND consent_revocation_source IS NULL AND consent_revocation_reason IS NULL)
        OR
        (consent_revoked_at IS NOT NULL
          AND nullif(trim(consent_revoked_by), '') IS NOT NULL
          AND consent_revocation_source IS NOT NULL
          AND consent_revocation_source IN ('support_verified', 'privacy_admin')
          AND nullif(trim(consent_revocation_reason), '') IS NOT NULL
          AND length(trim(consent_revocation_reason)) BETWEEN 5 AND 500)
      );
  END IF;
END
$constraint$;

COMMENT ON COLUMN public.urbanleads_buyer_requests.consent_revoked_at IS
  'Timestamp when sharing consent was revoked through the private verified-support authority.';
COMMENT ON COLUMN public.urbanleads_buyer_requests.consent_revoked_by IS
  'Verified internal support/admin actor identifier; never a buyer-supplied identity claim.';
COMMENT ON COLUMN public.urbanleads_buyer_requests.consent_revocation_source IS
  'Private revocation authority: support_verified or privacy_admin.';
COMMENT ON COLUMN public.urbanleads_buyer_requests.consent_revocation_reason IS
  'Auditable reason recorded by the trusted internal revocation authority.';

-- Fail closed for duplicate submissions of a request whose consent was revoked.
-- Preserve the existing validation, rate limits, dedupe behavior and qualification logic.
DO $submit_guard$
DECLARE
  v_definition text;
  v_old text;
  v_new text;
BEGIN
  SELECT pg_get_functiondef('public.submit_urbanleads_buyer_request(jsonb)'::regprocedure)
    INTO v_definition;

  v_old := E'    return jsonb_build_object(\n      ''success'', true,\n      ''duplicate'', true,\n      ''request_id'', v_request_id,';
  v_new := E'    IF EXISTS (\n      SELECT 1 FROM public.urbanleads_buyer_requests r\n      WHERE r.id = v_request_id AND r.consent_revoked_at IS NOT NULL\n    ) THEN\n      RETURN jsonb_build_object(\n        ''success'', false, ''duplicate'', true, ''consent_revoked'', true,\n        ''matched_business_count'', 0, ''pending_match'', false\n      );\n    END IF;\n\n' || v_old;

  IF position(v_old IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Expected buyer-request duplicate response block not found; refusing to patch submit function';
  END IF;

  EXECUTE replace(v_definition, v_old, v_new);
END
$submit_guard$;

-- Pending matching must never select a request after its consent is revoked.
DO $pending_guard$
DECLARE
  v_definition text;
  v_old text := 'r.consent_text IS NOT NULL';
  v_new text := 'r.consent_text IS NOT NULL AND r.consent_revoked_at IS NULL';
BEGIN
  SELECT pg_get_functiondef('public.match_pending_urbanleads_buyer_requests(integer)'::regprocedure)
    INTO v_definition;

  IF position(v_old IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Expected pending matcher consent predicate not found; refusing to patch matcher';
  END IF;

  EXECUTE replace(v_definition, v_old, v_new);
END
$pending_guard$;

-- The leads AFTER INSERT trigger is the existing transactional producer.
-- Keep the notification scoped to NEW.business_id, use the existing unique
-- (lead_id, notification_type) index for retry/race safety, and do not put
-- buyer name, phone, email or free-text requirement in buyer-request notices.
CREATE OR REPLACE FUNCTION public.notify_business_new_lead()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $notification$
BEGIN
  INSERT INTO public.leadpilot_notifications(
    business_id, lead_id, notification_type, title, message
  ) VALUES (
    NEW.business_id,
    NEW.id,
    'new_enquiry',
    CASE WHEN NEW.source = 'UrbanLeads Buyer Request'
      THEN 'New buyer request'
      ELSE 'New customer enquiry'
    END,
    CASE WHEN NEW.source = 'UrbanLeads Buyer Request'
      THEN 'A buyer request matched your business. Review the full requirement in your UrbanLeads CRM.'
      ELSE left(coalesce(NEW.name, 'Customer') || ' submitted an enquiry: ' || coalesce(NEW.message, ''), 500)
    END
  )
  ON CONFLICT (lead_id, notification_type) WHERE lead_id IS NOT NULL DO NOTHING;

  RETURN NEW;
END
$notification$;

-- No public revoke endpoint: only the trusted service role may invoke this
-- after a support/privacy operator has independently verified the requester.
CREATE OR REPLACE FUNCTION public.revoke_urbanleads_buyer_request_consent(
  p_request_id uuid,
  p_verified_actor text,
  p_source text,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO 'public', 'pg_temp'
AS $revoke$
DECLARE
  v_request_id uuid;
BEGIN
  IF current_user NOT IN ('service_role', 'postgres') THEN
    RAISE EXCEPTION 'Consent revocation requires the private verified-support authority'
      USING ERRCODE = '42501';
  END IF;

  IF p_request_id IS NULL
    OR nullif(trim(p_verified_actor), '') IS NULL
    OR length(trim(p_verified_actor)) > 128
    OR p_source IS NULL OR p_source NOT IN ('support_verified', 'privacy_admin')
    OR length(trim(coalesce(p_reason, ''))) NOT BETWEEN 5 AND 500 THEN
    RAISE EXCEPTION 'Invalid consent revocation audit details';
  END IF;

  SELECT id INTO v_request_id
  FROM public.urbanleads_buyer_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF v_request_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'not_found', true);
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.urbanleads_buyer_requests
    WHERE id = p_request_id AND consent_revoked_at IS NOT NULL
  ) THEN
    RETURN jsonb_build_object('success', true, 'already_revoked', true);
  END IF;

  UPDATE public.urbanleads_buyer_requests
  SET consent_revoked_at = now(),
      consent_revoked_by = trim(p_verified_actor),
      consent_revocation_source = p_source,
      consent_revocation_reason = trim(p_reason)
  WHERE id = p_request_id
    AND consent_revoked_at IS NULL;

  -- Stop any future owner follow-up and remove contactability from matched CRM
  -- records. Keep the original requirement and match audit rows for provenance.
  UPDATE public.leads l
  SET phone = NULL,
      email = NULL,
      qualification_status = 'Consent revoked',
      qualification_notes = left(
        concat_ws(E'\n', nullif(l.qualification_notes, ''),
          'Buyer consent revoked; do not contact.'),
        1000
      )
  FROM public.urbanleads_buyer_request_matches m
  WHERE m.request_id = p_request_id
    AND l.id = m.lead_id;

  UPDATE public.leadpilot_followups f
  SET completed_at = coalesce(f.completed_at, now()),
      note = 'Cancelled because buyer consent was revoked.'
  FROM public.urbanleads_buyer_request_matches m
  WHERE m.request_id = p_request_id
    AND f.lead_id = m.lead_id
    AND f.completed_at IS NULL;

  DELETE FROM public.leadpilot_notifications n
  USING public.urbanleads_buyer_request_matches m
  WHERE m.request_id = p_request_id
    AND n.lead_id = m.lead_id
    AND n.notification_type = 'new_enquiry';

  RETURN jsonb_build_object('success', true, 'revoked', true);
END
$revoke$;

REVOKE EXECUTE ON FUNCTION public.revoke_urbanleads_buyer_request_consent(uuid, text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_urbanleads_buyer_request_consent(uuid, text, text, text)
  TO service_role;

COMMENT ON FUNCTION public.revoke_urbanleads_buyer_request_consent(uuid, text, text, text) IS
  'Private service_role-only revocation after independent buyer identity verification by support/privacy staff. No public or buyer-unauthenticated execution.';
