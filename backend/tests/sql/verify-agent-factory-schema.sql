\set ON_ERROR_STOP on
DO $$
BEGIN
  IF to_regclass('public.urbanleads_ai_agents') IS NULL
     OR to_regclass('public.urbanleads_ai_agent_runs') IS NULL
     OR to_regclass('public.urbanleads_ai_agent_run_events') IS NULL
     OR to_regclass('public.urbanleads_ai_models') IS NULL
     OR to_regclass('public.urbanleads_ai_model_providers') IS NULL THEN
    RAISE EXCEPTION 'AGENT_FACTORY_SCHEMA_MISSING';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.urbanleads_ai_agents WHERE id='lead_quality_audit' AND lifecycle_status='available' AND execution_mode='read_only') THEN
    RAISE EXCEPTION 'READ_ONLY_AUDIT_AGENT_NOT_SEEDED';
  END IF;
  IF EXISTS (SELECT 1 FROM public.urbanleads_ai_models WHERE execution_enabled) THEN
    RAISE EXCEPTION 'UNVALIDATED_MODEL_RUNTIME_MUST_REMAIN_DISABLED';
  END IF;
  IF has_table_privilege('authenticated','public.urbanleads_ai_agent_runs','SELECT') THEN
    RAISE EXCEPTION 'AUTHENTICATED_MUST_NOT_READ_AGENT_RUNS_DIRECTLY';
  END IF;
END $$;
