-- Atomically enforce per-requester/per-business Agent Factory run quotas.
-- The advisory transaction lock serializes concurrent run creation attempts.
CREATE OR REPLACE FUNCTION public.urbanleads_create_agent_run_with_quota(
  p_business_id uuid,
  p_requested_by uuid,
  p_agent_id text,
  p_max_runs integer DEFAULT 10,
  p_window_minutes integer DEFAULT 60
)
RETURNS TABLE(quota_exceeded boolean, run_id uuid, recent_run_count bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_owner_user_id uuid;
  v_recent_count bigint;
  v_run_id uuid;
BEGIN
  IF p_business_id IS NULL OR p_requested_by IS NULL OR p_agent_id IS NULL
     OR p_max_runs IS NULL OR p_max_runs < 1 OR p_max_runs > 100
     OR p_window_minutes IS NULL OR p_window_minutes < 1 OR p_window_minutes > 1440 THEN
    RAISE EXCEPTION 'INVALID_AGENT_RUN_QUOTA_ARGUMENTS';
  END IF;

  SELECT owner_user_id INTO v_owner_user_id
  FROM public.businesses
  WHERE id = p_business_id
  FOR UPDATE;
  IF v_owner_user_id IS NULL OR v_owner_user_id <> p_requested_by THEN
    RAISE EXCEPTION 'AGENT_RUN_OWNER_MISMATCH';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.urbanleads_ai_agents
    WHERE id = p_agent_id
      AND lifecycle_status = 'available'
      AND execution_mode = 'read_only'
  ) THEN
    RAISE EXCEPTION 'AGENT_NOT_AVAILABLE';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtextextended(p_business_id::text || ':' || p_requested_by::text, 0)
  );

  SELECT count(*) INTO v_recent_count
  FROM public.urbanleads_ai_agent_runs
  WHERE business_id = p_business_id
    AND requested_by = p_requested_by
    AND created_at >= now() - make_interval(mins => p_window_minutes);

  IF v_recent_count >= p_max_runs THEN
    RETURN QUERY SELECT true, NULL::uuid, v_recent_count;
    RETURN;
  END IF;

  INSERT INTO public.urbanleads_ai_agent_runs (
    agent_id, business_id, requested_by, status, input, started_at
  )
  VALUES (p_agent_id, p_business_id, p_requested_by, 'running', '{}'::jsonb, now())
  RETURNING id INTO v_run_id;

  -- Record acceptance in the same transaction as run creation so no run can
  -- commit without its initial audit event.
  INSERT INTO public.urbanleads_ai_agent_run_events (run_id, event_type, detail)
  VALUES (v_run_id, 'accepted', jsonb_build_object('requested_by', p_requested_by));

  RETURN QUERY SELECT false, v_run_id, v_recent_count + 1;
END;
$$;

REVOKE ALL ON FUNCTION public.urbanleads_create_agent_run_with_quota(uuid, uuid, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.urbanleads_create_agent_run_with_quota(uuid, uuid, text, integer, integer) TO service_role;
