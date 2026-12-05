-- Run after 20261205140000_urbanleads_growth_experiment_worker_grants.sql.
-- Read-only post-migration verification. This script never changes grants or data.
DO $$
BEGIN
  IF NOT has_table_privilege('authenticated', 'public.leadpilot_growth_opportunities', 'SELECT') THEN
    RAISE EXCEPTION 'Missing authenticated SELECT on leadpilot_growth_opportunities';
  END IF;
  IF NOT has_table_privilege('authenticated', 'public.leadpilot_growth_experiments', 'SELECT') THEN
    RAISE EXCEPTION 'Missing authenticated SELECT on leadpilot_growth_experiments';
  END IF;
  IF NOT has_table_privilege('service_role', 'public.leadpilot_growth_experiments', 'SELECT') THEN
    RAISE EXCEPTION 'Missing service_role SELECT on leadpilot_growth_experiments';
  END IF;
  IF NOT has_table_privilege('service_role', 'public.leadpilot_growth_experiments', 'INSERT') THEN
    RAISE EXCEPTION 'Missing service_role INSERT on leadpilot_growth_experiments';
  END IF;
  IF has_table_privilege('anon', 'public.leadpilot_growth_opportunities', 'SELECT')
     OR has_table_privilege('anon', 'public.leadpilot_growth_experiments', 'SELECT') THEN
    RAISE EXCEPTION 'Unexpected anon SELECT grant on Growth Engine tables';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'leadpilot_growth_opportunities'
      AND policyname = 'leadpilot_growth_opportunities_owner_select'
      AND cmd = 'SELECT'
      AND 'authenticated' = ANY(roles)
      AND qual ILIKE '%owner_user_id%'
  ) THEN
    RAISE EXCEPTION 'Missing owner-scoped SELECT RLS policy on leadpilot_growth_opportunities';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'leadpilot_growth_experiments'
      AND policyname = 'leadpilot_growth_experiments_owner_select'
      AND cmd = 'SELECT'
      AND 'authenticated' = ANY(roles)
      AND qual ILIKE '%owner_user_id%'
  ) THEN
    RAISE EXCEPTION 'Missing owner-scoped SELECT RLS policy on leadpilot_growth_experiments';
  END IF;
END $$;
