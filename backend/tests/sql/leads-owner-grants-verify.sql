DO $$
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.leads'::regclass) THEN
    RAISE EXCEPTION 'LEADS_RLS_DISABLED';
  END IF;
  IF NOT has_table_privilege('authenticated','public.leads','SELECT')
     OR NOT has_table_privilege('authenticated','public.leads','INSERT')
     OR NOT has_table_privilege('authenticated','public.leads','UPDATE')
     OR NOT has_table_privilege('authenticated','public.leads','DELETE') THEN
    RAISE EXCEPTION 'AUTHENTICATED_CRM_CRUD_GRANTS_MISSING';
  END IF;
  IF has_table_privilege('anon','public.leads','SELECT')
     OR has_table_privilege('anon','public.leads','INSERT')
     OR has_table_privilege('anon','public.leads','UPDATE')
     OR has_table_privilege('anon','public.leads','DELETE') THEN
    RAISE EXCEPTION 'ANONYMOUS_CRM_ACCESS_GRANTED';
  END IF;
  IF (SELECT count(*) FROM pg_policy WHERE polrelid='public.leads'::regclass AND polcmd IN ('r','a','w','d')) <> 4 THEN
    RAISE EXCEPTION 'OWNER_POLICY_COVERAGE_CHANGED';
  END IF;
END $$;
