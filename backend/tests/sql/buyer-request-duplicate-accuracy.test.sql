\set ON_ERROR_STOP on
DO $$
DECLARE
  v jsonb;
BEGIN
  v := public.submit_urbanleads_buyer_request('{"dedupe_key":"matched-two"}'::jsonb);
  IF v->>'request_id' IS DISTINCT FROM '00000000-0000-0000-0000-000000000002'
     OR (v->>'matched_business_count')::integer IS DISTINCT FROM 2
     OR (v->>'pending_match')::boolean IS DISTINCT FROM true
     OR (v->>'duplicate')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Expected duplicate with two matches and pending=true, got %', v;
  END IF;

  v := public.submit_urbanleads_buyer_request('{"dedupe_key":"matched-five"}'::jsonb);
  IF v->>'request_id' IS DISTINCT FROM '00000000-0000-0000-0000-000000000005'
     OR (v->>'matched_business_count')::integer IS DISTINCT FROM 5
     OR (v->>'pending_match')::boolean IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Expected five matches and pending=false, got %', v;
  END IF;

  v := public.submit_urbanleads_buyer_request('{"dedupe_key":"pending-zero"}'::jsonb);
  IF v->>'request_id' IS DISTINCT FROM '00000000-0000-0000-0000-000000000000'
     OR (v->>'matched_business_count')::integer IS DISTINCT FROM 0
     OR (v->>'pending_match')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Expected zero matches and pending=true, got %', v;
  END IF;

  v := public.submit_urbanleads_buyer_request('{"dedupe_key":"attempt-only"}'::jsonb);
  IF (v->>'duplicate')::boolean IS DISTINCT FROM true
     OR v->>'request_id' IS NOT NULL
     OR (v->>'matched_business_count')::integer IS DISTINCT FROM 0
     OR (v->>'pending_match')::boolean IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Expected attempt-only duplicate without a request id, got %', v;
  END IF;
END
$$;
