-- Verify CRM has only intended authenticated row-scoped CRUD grants, and browser roles
-- do not receive elevated table privileges (TRUNCATE, REFERENCES, TRIGGER, MAINTAIN).
DO $body$
BEGIN
  IF NOT has_table_privilege('authenticated', 'public.leads', 'SELECT')
     OR NOT has_table_privilege('authenticated', 'public.leads', 'INSERT')
     OR NOT has_table_privilege('authenticated', 'public.leads', 'UPDATE')
     OR NOT has_table_privilege('authenticated', 'public.leads', 'DELETE') THEN
    RAISE EXCEPTION 'Authenticated role is missing expected CRM leads CRUD privileges';
  END IF;
  IF has_table_privilege('anon', 'public.leads', 'SELECT')
     OR has_table_privilege('anon', 'public.leads', 'INSERT')
     OR has_table_privilege('anon', 'public.leads', 'UPDATE')
     OR has_table_privilege('anon', 'public.leads', 'DELETE') THEN
    RAISE EXCEPTION 'Anon role must not have CRM leads CRUD privileges';
  END IF;
END
$body$;
CREATE TABLE public.privilege_test_postgres_after_migration (id integer);
SET ROLE supabase_admin;
CREATE TABLE public.privilege_test_supabase_admin_after_migration (id integer);
RESET ROLE;

DO $$
DECLARE
  v_table text;
  v_privilege text;
  v_role text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'public.privilege_test_postgres_after_migration',
    'public.privilege_test_supabase_admin_after_migration'
  ] LOOP
    FOREACH v_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      FOREACH v_privilege IN ARRAY ARRAY['TRUNCATE', 'REFERENCES', 'TRIGGER'] LOOP
        IF has_table_privilege(v_role, v_table, v_privilege) THEN
          RAISE EXCEPTION '% unexpectedly has % on %', v_role, v_privilege, v_table;
        END IF;
      END LOOP;
      IF current_setting('server_version_num')::integer >= 170000
         AND has_table_privilege(v_role, v_table, 'MAINTAIN') THEN
        RAISE EXCEPTION '% unexpectedly has MAINTAIN on %', v_role, v_table;
      END IF;
    END LOOP;
  END LOOP;
END
$$;

DROP TABLE public.privilege_test_supabase_admin_after_migration;
DROP TABLE public.privilege_test_postgres_after_migration;
