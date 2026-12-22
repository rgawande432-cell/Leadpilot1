BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);

DO $owner_scope$
DECLARE
  v_count integer;
  v_rows integer;
  v_denied boolean := false;
BEGIN
  SELECT count(*) INTO v_count FROM public.leadpilot_followups;
  IF v_count <> 1 THEN RAISE EXCEPTION 'Owner A should see exactly one follow-up, saw %',v_count; END IF;

  UPDATE public.leadpilot_followups SET note='owner-a-updated'
   WHERE id='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN RAISE EXCEPTION 'Owner A could not update own follow-up'; END IF;

  UPDATE public.leadpilot_followups SET note='cross-owner-write'
   WHERE id='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN RAISE EXCEPTION 'Owner A updated another owner follow-up'; END IF;

  DELETE FROM public.leadpilot_followups
   WHERE id='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN RAISE EXCEPTION 'Owner A deleted another owner follow-up'; END IF;

  BEGIN
    INSERT INTO public.leadpilot_followups(business_id,lead_reference)
    VALUES('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','cross-owner-insert');
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN RAISE EXCEPTION 'Owner A inserted follow-up for Owner B'; END IF;
END
$owner_scope$;

SELECT set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
DO $owner_b_scope$
DECLARE v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.leadpilot_followups;
  IF v_count <> 1 THEN RAISE EXCEPTION 'Owner B should see exactly one follow-up, saw %',v_count; END IF;
END
$owner_b_scope$;
ROLLBACK;
