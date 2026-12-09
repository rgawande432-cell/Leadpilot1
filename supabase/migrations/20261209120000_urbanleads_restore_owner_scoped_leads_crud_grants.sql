-- Restore only row-scoped CRUD table privileges for the authenticated CRM role.
-- Existing owner-scoped RLS policies remain the authorization boundary.
DO $$
DECLARE
  v_rls_enabled boolean;
  v_owner_policy_count integer;
BEGIN
  SELECT c.relrowsecurity
    INTO v_rls_enabled
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname = 'leads'
    AND c.relkind = 'r';

  IF coalesce(v_rls_enabled, false) = false THEN
    RAISE EXCEPTION 'Refusing to grant CRM access: public.leads must have RLS enabled';
  END IF;

  SELECT count(*)
    INTO v_owner_policy_count
  FROM pg_policy p
  WHERE p.polrelid = 'public.leads'::regclass
    AND p.polcmd IN ('r', 'a', 'w', 'd')
    AND position('auth.uid()' in lower(
      coalesce(pg_get_expr(p.polqual, p.polrelid), '') || ' ' ||
      coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '')
    )) > 0
    AND position('owner_user_id' in lower(
      coalesce(pg_get_expr(p.polqual, p.polrelid), '') || ' ' ||
      coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '')
    )) > 0;

  IF v_owner_policy_count < 4 THEN
    RAISE EXCEPTION 'Refusing to grant CRM access: expected four owner-scoped SELECT/INSERT/UPDATE/DELETE policies on public.leads; found %', v_owner_policy_count;
  END IF;
END
$$;

GRANT SELECT, INSERT, UPDATE, DELETE
ON TABLE public.leads
TO authenticated;

DO $$
BEGIN
  IF NOT has_table_privilege('authenticated', 'public.leads', 'SELECT')
     OR NOT has_table_privilege('authenticated', 'public.leads', 'INSERT')
     OR NOT has_table_privilege('authenticated', 'public.leads', 'UPDATE')
     OR NOT has_table_privilege('authenticated', 'public.leads', 'DELETE') THEN
    RAISE EXCEPTION 'Authenticated CRM CRUD grants were not restored';
  END IF;

  IF has_table_privilege('anon', 'public.leads', 'SELECT')
     OR has_table_privilege('anon', 'public.leads', 'INSERT')
     OR has_table_privilege('anon', 'public.leads', 'UPDATE')
     OR has_table_privilege('anon', 'public.leads', 'DELETE') THEN
    RAISE EXCEPTION 'Anonymous CRM table access must remain revoked';
  END IF;
END
$$;
