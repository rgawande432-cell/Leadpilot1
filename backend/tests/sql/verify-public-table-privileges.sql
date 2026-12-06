-- Verify current and future public tables do not grant browser roles
-- TRUNCATE, REFERENCES, TRIGGER, or PostgreSQL 17 MAINTAIN privileges.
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
