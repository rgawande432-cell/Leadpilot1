DO $$
DECLARE
  v_count integer;
  v_enabled integer;
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.urbanleads_ai_model_providers'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.urbanleads_ai_models'::regclass) THEN
    RAISE EXCEPTION 'Model Factory registry tables must have RLS enabled';
  END IF;
  IF has_table_privilege('anon', 'public.urbanleads_ai_models', 'SELECT')
     OR has_table_privilege('authenticated', 'public.urbanleads_ai_models', 'SELECT') THEN
    RAISE EXCEPTION 'Public roles must not read the model registry directly';
  END IF;
  IF NOT has_table_privilege('service_role', 'public.urbanleads_ai_models', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.urbanleads_ai_models', 'INSERT') THEN
    RAISE EXCEPTION 'service_role is missing model registry access';
  END IF;
  SELECT count(*), count(*) FILTER (WHERE execution_enabled)
    INTO v_count, v_enabled
    FROM public.urbanleads_ai_models;
  IF v_count <> 3 OR v_enabled <> 0 THEN
    RAISE EXCEPTION 'Expected three catalog models and zero enabled runtimes; got %, %', v_count, v_enabled;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.urbanleads_ai_models
    WHERE paid_api_required OR NOT requires_owner_runtime OR lifecycle_status <> 'planned'
  ) THEN
    RAISE EXCEPTION 'Catalog models must remain planned, local-runtime-only and paid-API-free';
  END IF;
END $$;
