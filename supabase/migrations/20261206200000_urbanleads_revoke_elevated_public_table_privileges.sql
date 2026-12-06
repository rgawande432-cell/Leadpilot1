-- Row Level Security does not apply to TRUNCATE. Keep browser roles on
-- row-scoped CRUD governed by RLS; schema/maintenance privileges stay server-side.
REVOKE TRUNCATE, REFERENCES, TRIGGER
ON ALL TABLES IN SCHEMA public
FROM anon, authenticated;

-- Apply the same least-privilege rule to tables created by either migration owner.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLES FROM anon, authenticated;

-- PostgreSQL 17 added the MAINTAIN table privilege. Revoke it where supported.
DO $$
BEGIN
  IF current_setting('server_version_num')::integer >= 170000 THEN
    EXECUTE 'REVOKE MAINTAIN ON ALL TABLES IN SCHEMA public FROM anon, authenticated';
    EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE MAINTAIN ON TABLES FROM anon, authenticated';
    EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public REVOKE MAINTAIN ON TABLES FROM anon, authenticated';
  END IF;
END
$$;

-- Fail the migration if an elevated browser-role privilege remains.
DO $$
DECLARE
  v_bad text;
BEGIN
  SELECT string_agg(format('%I.%I (%s: %s)', n.nspname, c.relname, r.role_name, p.privilege_name), ', ')
    INTO v_bad
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  CROSS JOIN (VALUES ('anon'), ('authenticated')) AS r(role_name)
  CROSS JOIN (VALUES ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) AS p(privilege_name)
  WHERE n.nspname = 'public'
    AND c.relkind IN ('r', 'p')
    AND has_table_privilege(r.role_name, c.oid, p.privilege_name);

  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'Elevated browser-role table privileges remain: %', v_bad;
  END IF;

  IF current_setting('server_version_num')::integer >= 170000 THEN
    SELECT string_agg(format('%I.%I (%s: MAINTAIN)', n.nspname, c.relname, r.role_name), ', ')
      INTO v_bad
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    CROSS JOIN (VALUES ('anon'), ('authenticated')) AS r(role_name)
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p')
      AND has_table_privilege(r.role_name, c.oid, 'MAINTAIN');

    IF v_bad IS NOT NULL THEN
      RAISE EXCEPTION 'Elevated browser-role MAINTAIN privileges remain: %', v_bad;
    END IF;
  END IF;
END
$$;
