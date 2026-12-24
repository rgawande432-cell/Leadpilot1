DO $migration$
DECLARE
  v_def text;
  v_old text := $old$  if exists (
    select 1 from public.urbanleads_buyer_request_attempts where dedupe_key = v_dedupe_key
  ) or exists (
    select 1 from public.urbanleads_buyer_requests where dedupe_key = v_dedupe_key
  ) then
    return jsonb_build_object('success', true, 'duplicate', true, 'matched_business_count', 0);
  end if;$old$;
  v_new text := $new$  if exists (
    select 1 from public.urbanleads_buyer_request_attempts where dedupe_key = v_dedupe_key
  ) or exists (
    select 1 from public.urbanleads_buyer_requests where dedupe_key = v_dedupe_key
  ) then
    select r.id, coalesce((
      select count(*) from public.urbanleads_buyer_request_matches m where m.request_id = r.id
    ), 0)::integer
    into v_request_id, v_count
    from public.urbanleads_buyer_requests r
    where r.dedupe_key = v_dedupe_key
    limit 1;
    return jsonb_build_object(
      'success', true,
      'duplicate', true,
      'request_id', v_request_id,
      'matched_business_count', coalesce(v_count, 0),
      'pending_match', v_request_id is not null and coalesce(v_count, 0) < 5
    );
  end if;$new$;
BEGIN
  SELECT pg_get_functiondef('public.submit_urbanleads_buyer_request(jsonb)'::regprocedure) INTO v_def;
  IF position(v_old in v_def) = 0 THEN
    RAISE EXCEPTION 'Expected duplicate-handling block not found; migration aborted';
  END IF;
  v_def := replace(v_def, v_old, v_new);
  EXECUTE v_def;
END
$migration$;
