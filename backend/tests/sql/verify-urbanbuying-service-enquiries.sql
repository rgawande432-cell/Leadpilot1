\set ON_ERROR_STOP on

DO $$
DECLARE
  v_rls boolean;
  v_authenticated_select boolean;
  v_authenticated_insert boolean;
  v_anon_select boolean;
  v_policy_count integer;
BEGIN
  SELECT c.relrowsecurity INTO v_rls
  FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='public' AND c.relname='urbanbuying_service_enquiries';
  IF v_rls IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Service enquiry table must have RLS enabled';
  END IF;

  SELECT has_table_privilege('authenticated','public.urbanbuying_service_enquiries','SELECT') INTO v_authenticated_select;
  SELECT has_table_privilege('authenticated','public.urbanbuying_service_enquiries','INSERT') INTO v_authenticated_insert;
  SELECT has_table_privilege('anon','public.urbanbuying_service_enquiries','SELECT') INTO v_anon_select;
  IF NOT v_authenticated_select OR NOT v_authenticated_insert THEN
    RAISE EXCEPTION 'Authenticated users need SELECT and INSERT privileges';
  END IF;
  IF v_anon_select OR EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid=c.relnamespace
    CROSS JOIN LATERAL aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) acl
    WHERE n.nspname='public' AND c.relname='urbanbuying_service_enquiries'
      AND acl.grantee=0 AND acl.privilege_type='SELECT'
  ) THEN
    RAISE EXCEPTION 'Anonymous/public table access must remain revoked';
  END IF;

  SELECT count(*) INTO v_policy_count
  FROM pg_policies
  WHERE schemaname='public' AND tablename='urbanbuying_service_enquiries'
    AND roles @> ARRAY['authenticated']::name[];
  IF v_policy_count <> 2 THEN
    RAISE EXCEPTION 'Expected exactly two authenticated owner-scoped policies, got %',v_policy_count;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname='urbanbuying_service_admins' AND c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'Service admin allowlist must have RLS enabled';
  END IF;
  IF has_table_privilege('authenticated','public.urbanbuying_service_admins','SELECT')
     OR has_table_privilege('anon','public.urbanbuying_service_admins','SELECT') THEN
    RAISE EXCEPTION 'Service admin allowlist must not be readable by client roles';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='urbanbuying_service_enquiries'
      AND column_name='requester_user_id' AND is_nullable='NO'
  ) THEN
    RAISE EXCEPTION 'Requester ownership must be mandatory';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.urbanbuying_service_enquiries'::regclass
      AND contype='c' AND pg_get_constraintdef(oid) LIKE '%service%'
  ) THEN
    RAISE EXCEPTION 'Service allow-list constraint is missing';
  END IF;
END $$;
