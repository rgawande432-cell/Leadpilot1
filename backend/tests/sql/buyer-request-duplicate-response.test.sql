\set ON_ERROR_STOP on
DO $$
DECLARE
  v_result jsonb;
  v_request uuid := '11111111-1111-4111-8111-111111111111';
BEGIN
  INSERT INTO public.urbanleads_buyer_requests(id,dedupe_key,matched_business_count)
  VALUES (v_request,'matched-two',2),('22222222-2222-4222-8222-222222222222','pending-zero',0),
         ('33333333-3333-4333-8333-333333333333','complete-five',5);
  INSERT INTO public.urbanleads_buyer_request_matches(request_id,business_id,lead_id)
  SELECT v_request, gen_random_uuid(), gen_random_uuid() FROM generate_series(1,2);
  INSERT INTO public.urbanleads_buyer_request_matches(request_id,business_id,lead_id)
  SELECT '33333333-3333-4333-8333-333333333333', gen_random_uuid(), gen_random_uuid() FROM generate_series(1,5);

  v_result := public.submit_urbanleads_buyer_request(jsonb_build_object('dedupe_key','matched-two'));
  IF v_result->>'request_id' <> v_request::text
     OR (v_result->>'matched_business_count')::integer <> 2
     OR (v_result->>'pending_match')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Matched duplicate response inaccurate: %', v_result;
  END IF;

  v_result := public.submit_urbanleads_buyer_request(jsonb_build_object('dedupe_key','pending-zero'));
  IF (v_result->>'matched_business_count')::integer <> 0
     OR (v_result->>'pending_match')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Pending duplicate response inaccurate: %', v_result;
  END IF;

  v_result := public.submit_urbanleads_buyer_request(jsonb_build_object('dedupe_key','complete-five'));
  IF (v_result->>'matched_business_count')::integer <> 5
     OR (v_result->>'pending_match')::boolean IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Fully matched duplicate response inaccurate: %', v_result;
  END IF;

  INSERT INTO public.urbanleads_buyer_request_attempts(dedupe_key) VALUES ('attempt-only');
  v_result := public.submit_urbanleads_buyer_request(jsonb_build_object('dedupe_key','attempt-only'));
  IF (v_result->>'request_id') IS NOT NULL
     OR (v_result->>'matched_business_count')::integer <> 0
     OR (v_result->>'pending_match')::boolean IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Attempt-only duplicate response inaccurate: %', v_result;
  END IF;
END $$;
