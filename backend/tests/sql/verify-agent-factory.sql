DO $$
DECLARE
  v_count integer;
  v_available integer;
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
  SELECT count(*), count(*) FILTER (WHERE lifecycle_status = 'available')
    INTO v_count, v_available
    FROM public.urbanleads_ai_agents;
  IF v_count <> 15 OR v_available <> 1 THEN
    RAISE EXCEPTION 'Expected 15 catalog entries and exactly one executable agent; got %, %', v_count, v_available;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.urbanleads_ai_agents WHERE id = 'lead_quality_audit' AND execution_mode = 'read_only') THEN
    RAISE EXCEPTION 'Read-only lead quality audit agent is missing';
  END IF;
END $$;
