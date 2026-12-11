DO $$
DECLARE
  v_count integer;
  v_available integer;
  v_quota_definition text;
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.urbanleads_ai_agents'::regclass) THEN
    RAISE EXCEPTION 'Agent registry RLS is not enabled';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.urbanleads_ai_agent_runs'::regclass) THEN
    RAISE EXCEPTION 'Agent runs RLS is not enabled';
  END IF;
  IF has_table_privilege('anon', 'public.urbanleads_ai_agents', 'SELECT')
     OR has_table_privilege('authenticated', 'public.urbanleads_ai_agents', 'SELECT') THEN
    RAISE EXCEPTION 'Public roles must not read the agent registry directly';
  END IF;
  IF NOT has_table_privilege('service_role', 'public.urbanleads_ai_agents', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.urbanleads_ai_agent_runs', 'INSERT') THEN
    RAISE EXCEPTION 'service_role is missing required agent factory access';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.urbanleads_ai_agent_run_events'::regclass) THEN
    RAISE EXCEPTION 'Agent run event RLS is not enabled';
  END IF;
  IF has_table_privilege('anon', 'public.urbanleads_ai_agent_runs', 'SELECT')
     OR has_table_privilege('authenticated', 'public.urbanleads_ai_agent_runs', 'SELECT')
     OR has_table_privilege('anon', 'public.urbanleads_ai_agent_run_events', 'SELECT')
     OR has_table_privilege('authenticated', 'public.urbanleads_ai_agent_run_events', 'SELECT') THEN
    RAISE EXCEPTION 'Public roles must not read agent runs or events directly';
  END IF;
  IF has_table_privilege('service_role', 'public.urbanleads_ai_agent_run_events', 'UPDATE')
     OR has_table_privilege('service_role', 'public.urbanleads_ai_agent_run_events', 'DELETE') THEN
    RAISE EXCEPTION 'Agent run events must be immutable to service_role';
  END IF;
  IF NOT has_table_privilege('service_role', 'public.urbanleads_ai_agent_run_events', 'INSERT')
     OR NOT has_table_privilege('service_role', 'public.urbanleads_ai_agent_run_events', 'SELECT') THEN
    RAISE EXCEPTION 'service_role requires insert/select access to agent run events';
  END IF;
  SELECT count(*), count(*) FILTER (WHERE lifecycle_status = 'available')
    INTO v_count, v_available
    FROM public.urbanleads_ai_agents;
  IF v_count <> 15 OR v_available <> 1 THEN
    RAISE EXCEPTION 'Expected 15 catalog entries and exactly one executable agent; got %, %', v_count, v_available;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.urbanleads_ai_agents WHERE id = 'lead_quality_audit' AND execution_mode = 'read_only') THEN
    RAISE EXCEPTION 'Read-only lead quality audit agent is missing';
  END IF;
  IF to_regprocedure('public.urbanleads_create_agent_run_with_quota(uuid,uuid,text,integer,integer)') IS NULL THEN
    RAISE EXCEPTION 'Atomic Agent Factory quota RPC is missing';
  END IF;
  IF has_function_privilege('anon', 'public.urbanleads_create_agent_run_with_quota(uuid,uuid,text,integer,integer)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.urbanleads_create_agent_run_with_quota(uuid,uuid,text,integer,integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Public roles must not execute the Agent Factory quota RPC';
  END IF;
  IF NOT has_function_privilege('service_role', 'public.urbanleads_create_agent_run_with_quota(uuid,uuid,text,integer,integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'service_role must execute the Agent Factory quota RPC';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc
    WHERE oid = 'public.urbanleads_create_agent_run_with_quota(uuid,uuid,text,integer,integer)'::regprocedure
      AND prosecdef
      AND proconfig @> ARRAY['search_path=public, pg_temp']
  ) THEN
    RAISE EXCEPTION 'Agent Factory quota RPC must be SECURITY DEFINER with a pinned search_path';
  END IF;
  SELECT pg_get_functiondef('public.urbanleads_create_agent_run_with_quota(uuid,uuid,text,integer,integer)'::regprocedure)
    INTO v_quota_definition;
  IF position('FOR UPDATE' IN upper(v_quota_definition)) = 0 THEN
    RAISE EXCEPTION 'Agent Factory quota RPC must lock the business ownership row';
  END IF;
  IF position('PG_ADVISORY_XACT_LOCK' IN upper(v_quota_definition)) = 0 THEN
    RAISE EXCEPTION 'Agent Factory quota RPC must serialize concurrent quota checks';
  END IF;
  IF position('P_MAX_RUNS > 100' IN upper(v_quota_definition)) = 0
     OR position('P_WINDOW_MINUTES > 1440' IN upper(v_quota_definition)) = 0 THEN
    RAISE EXCEPTION 'Agent Factory quota RPC must cap caller-controlled quota bounds';
  END IF;

  IF to_regprocedure('public.urbanleads_finalize_agent_run(uuid,text,jsonb,text)') IS NULL THEN
    RAISE EXCEPTION 'Atomic Agent Factory terminal-state RPC is missing';
  END IF;
  IF has_function_privilege('anon', 'public.urbanleads_finalize_agent_run(uuid,text,jsonb,text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.urbanleads_finalize_agent_run(uuid,text,jsonb,text)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.urbanleads_finalize_agent_run(uuid,text,jsonb,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Agent Factory terminal-state RPC grants are invalid';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc
    WHERE oid = 'public.urbanleads_finalize_agent_run(uuid,text,jsonb,text)'::regprocedure
      AND prosecdef
      AND proconfig @> ARRAY['search_path=public, pg_temp']
  ) THEN
    RAISE EXCEPTION 'Agent Factory terminal-state RPC must pin SECURITY DEFINER search_path';
  END IF;
\nEND $;
