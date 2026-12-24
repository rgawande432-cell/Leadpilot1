CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE public.urbanleads_buyer_request_attempts (
  dedupe_key text PRIMARY KEY
);

CREATE TABLE public.urbanleads_buyer_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dedupe_key text NOT NULL UNIQUE
);

CREATE TABLE public.urbanleads_buyer_request_matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL,
  business_id uuid NOT NULL,
  lead_id uuid NOT NULL,
  match_score integer NOT NULL
);

CREATE OR REPLACE FUNCTION public.submit_urbanleads_buyer_request(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
AS $function$
DECLARE
  v_dedupe_key text := p_payload ->> 'dedupe_key';
  v_request_id uuid;
  v_count integer;
BEGIN
  if exists (
    select 1 from public.urbanleads_buyer_request_attempts where dedupe_key = v_dedupe_key
  ) or exists (
    select 1 from public.urbanleads_buyer_requests where dedupe_key = v_dedupe_key
  ) then
    return jsonb_build_object('success', true, 'duplicate', true, 'matched_business_count', 0);
  end if;
  return jsonb_build_object('success', false, 'duplicate', false);
END;
$function$;

INSERT INTO public.urbanleads_buyer_requests(id, dedupe_key) VALUES
  ('00000000-0000-0000-0000-000000000002', 'matched-two'),
  ('00000000-0000-0000-0000-000000000005', 'matched-five'),
  ('00000000-0000-0000-0000-000000000000', 'pending-zero');

INSERT INTO public.urbanleads_buyer_request_attempts(dedupe_key)
VALUES ('attempt-only');

INSERT INTO public.urbanleads_buyer_request_matches(request_id, business_id, lead_id, match_score)
SELECT '00000000-0000-0000-0000-000000000002'::uuid,
       md5(g::text)::uuid, md5(('lead-' || g)::text)::uuid, 80
FROM generate_series(1, 2) AS g;

INSERT INTO public.urbanleads_buyer_request_matches(request_id, business_id, lead_id, match_score)
SELECT '00000000-0000-0000-0000-000000000005'::uuid,
       md5(('business-' || g)::text)::uuid, md5(('lead-' || g)::text)::uuid, 80
FROM generate_series(1, 5) AS g;
