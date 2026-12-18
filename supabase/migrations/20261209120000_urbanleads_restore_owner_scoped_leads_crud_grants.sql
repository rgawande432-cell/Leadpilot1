-- Restore only row-scoped CRUD table privileges for the authenticated CRM role.
-- Existing owner-scoped RLS policies remain the authorization boundary.
-- Validate command coverage independently; duplicate policies for one command
-- must never satisfy the four-command precondition.
DO $body$
DECLARE
  v_rls_enabled boolean;
  v_missing_commands text[];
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

  -- Require a permissive policy that applies to authenticated (or PUBLIC),
  -- with an owner predicate in the expression that authorizes each command.
  -- UPDATE must constrain both old and new rows. A policy for anon alone
  -- must never satisfy the authenticated CRM access precondition.
  SELECT array_agg(required.command_name ORDER BY required.command_name)
    INTO v_missing_commands
  FROM (VALUES
    ('SELECT', 'r'),
    ('INSERT', 'a'),
    ('UPDATE', 'w'),
    ('DELETE', 'd')
  ) AS required(command_name, policy_command)
  WHERE NOT EXISTS (
    SELECT 1
    FROM pg_policy p
    WHERE p.polrelid = 'public.leads'::regclass
      AND p.polcmd = required.policy_command
      AND p.polpermissive
      AND (
        0 = ANY(p.polroles)
        OR (SELECT r.oid FROM pg_roles r WHERE r.rolname = 'authenticated') = ANY(p.polroles)
      )
      AND (
        CASE required.policy_command
          WHEN 'r' THEN
            position('auth.uid()' in lower(coalesce(pg_get_expr(p.polqual, p.polrelid), ''))) > 0
            AND position('owner_user_id' in lower(coalesce(pg_get_expr(p.polqual, p.polrelid), ''))) > 0
          WHEN 'a' THEN
            position('auth.uid()' in lower(coalesce(pg_get_expr(p.polwithcheck, p.polrelid), ''))) > 0
            AND position('owner_user_id' in lower(coalesce(pg_get_expr(p.polwithcheck, p.polrelid), ''))) > 0
          WHEN 'w' THEN
            position('auth.uid()' in lower(coalesce(pg_get_expr(p.polqual, p.polrelid), ''))) > 0
            AND position('owner_user_id' in lower(coalesce(pg_get_expr(p.polqual, p.polrelid), ''))) > 0
            AND position('auth.uid()' in lower(coalesce(pg_get_expr(p.polwithcheck, p.polrelid), ''))) > 0
            AND position('owner_user_id' in lower(coalesce(pg_get_expr(p.polwithcheck, p.polrelid), ''))) > 0
          WHEN 'd' THEN
            position('auth.uid()' in lower(coalesce(pg_get_expr(p.polqual, p.polrelid), ''))) > 0
            AND position('owner_user_id' in lower(coalesce(pg_get_expr(p.polqual, p.polrelid), ''))) > 0
          ELSE false
        END
      )
  );

  IF coalesce(array_length(v_missing_commands, 1), 0) > 0 THEN
    RAISE EXCEPTION 'Refusing to grant CRM access: missing owner-scoped policy coverage for % on public.leads',
      array_to_string(v_missing_commands, ', ');
  END IF;
END
$body$;

GRANT SELECT, INSERT, UPDATE, DELETE
ON TABLE public.leads
TO authenticated;

DO $body$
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
$body$;
