DO $$
BEGIN
  IF has_table_privilege('authenticated','public.leads','SELECT')
     OR has_table_privilege('authenticated','public.leads','INSERT')
     OR has_table_privilege('authenticated','public.leads','UPDATE')
     OR has_table_privilege('authenticated','public.leads','DELETE') THEN
    RAISE EXCEPTION 'FAIL_CLOSED_MIGRATION_GRANTED_ACCESS_WITHOUT_RLS';
  END IF;
END $$;
