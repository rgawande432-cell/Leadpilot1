CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE public.urbanleads_buyer_request_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dedupe_key text NOT NULL UNIQUE
);
CREATE TABLE public.urbanleads_buyer_requests (
  id uuid PRIMARY KEY,
  dedupe_key text NOT NULL UNIQUE,
  matched_business_count integer NOT NULL DEFAULT 0
);
CREATE TABLE public.urbanleads_buyer_request_matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL,
  business_id uuid NOT NULL,
  lead_id uuid NOT NULL
);
CREATE OR REPLACE FUNCTION public.submit_urbanleads_buyer_request(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
AS $function$
DECLARE
  v_dedupe_key text;
  v_request_id uuid;
  v_count integer;
BEGIN
  v_dedupe_key := p_payload->>'dedupe_key';
  if exists (
    select 1 from public.urbanleads_buyer_request_attempts where dedupe_key = v_dedupe_key
  ) or exists (
    select 1 from public.urbanleads_buyer_requests where dedupe_key = v_dedupe_key
  ) then
    return jsonb_build_object('success', true, 'duplicate', true, 'matched_business_count', 0);
  end if;
  return jsonb_build_object('success', false);
END;
$function$;
