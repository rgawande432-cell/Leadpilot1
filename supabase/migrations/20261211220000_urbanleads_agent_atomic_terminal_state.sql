-- Atomically transition an Agent Factory run and append its terminal audit event.
-- Only the service role may call this RPC; terminal states cannot be overwritten.
CREATE OR REPLACE FUNCTION public.urbanleads_finalize_agent_run(
  p_run_id uuid,
  p_status text,
  p_output jsonb DEFAULT NULL,
  p_error_code text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_run_business_id uuid;
BEGIN
  IF p_run_id IS NULL OR p_status NOT IN ('succeeded', 'failed')
     OR (p_status = 'succeeded' AND (p_output IS NULL OR jsonb_typeof(p_output) <> 'object' OR p_error_code IS NOT NULL))
     OR (p_status = 'failed' AND (p_output IS NOT NULL OR p_error_code IS NULL OR length(p_error_code) > 80)) THEN
    RAISE EXCEPTION 'INVALID_AGENT_RUN_TERMINAL_STATE';
  END IF;

  UPDATE public.urbanleads_ai_agent_runs
  SET status = p_status,
      output = p_output,
      error_code = p_error_code,
      completed_at = now()
  WHERE id = p_run_id AND status = 'running'
  RETURNING business_id INTO v_run_business_id;

  IF v_run_business_id IS NULL THEN
    RETURN false;
  END IF;

  INSERT INTO public.urbanleads_ai_agent_run_events (run_id, event_type, detail)
  VALUES (
    p_run_id,
    CASE WHEN p_status = 'succeeded' THEN 'completed' ELSE 'failed' END,
    CASE WHEN p_status = 'succeeded'
      THEN jsonb_build_object('result_type', p_output ->> 'audit_type')
      ELSE jsonb_build_object('error_code', p_error_code)
    END
  );

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.urbanleads_finalize_agent_run(uuid, text, jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.urbanleads_finalize_agent_run(uuid, text, jsonb, text) TO service_role;
