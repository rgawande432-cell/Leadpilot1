-- Read-only UrbanLeads security and automation verification.
-- Run manually in Supabase SQL Editor; this script does not change schema or data.

-- 1) Sensitive tables must have RLS enabled; anon must not read buyer/contact tables.
select
  c.relname as table_name,
  c.relrowsecurity as rls_enabled,
  has_table_privilege('anon', c.oid, 'SELECT') as anon_can_select,
  has_table_privilege('authenticated', c.oid, 'SELECT') as authenticated_can_select
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind = 'r'
  and c.relname in (
    'leads',
    'leadpilot_notifications',
    'leadpilot_followups',
    'urbanleads_buyer_requests',
    'urbanleads_buyer_request_matches',
    'urbanleads_buyer_request_attempts',
    'urbanleads_social_connections',
    'urbanleads_social_oauth_states'
  )
order by c.relname;

-- 2) Owner-scoped SECURITY DEFINER RPCs: anon must not execute; authenticated
-- execution is intentional only because each function checks auth.uid() ownership.
select
  p.proname,
  p.prosecdef as security_definer,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_can_execute,
  position('auth.uid()' in pg_get_functiondef(p.oid)) > 0 as has_owner_identity_check,
  position('auth.uid() is null' in lower(pg_get_functiondef(p.oid))) > 0 as has_explicit_null_identity_guard
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'leadpilot_engine_health',
    'mark_public_prospect_contact_verified',
    'save_verified_intent_as_prospect'
  )
order by p.proname;

-- 3) Scheduled automation should remain enabled and use Vault for worker token.
select
  jobname,
  schedule,
  active,
  (jobname <> 'leadpilot-discovery-edge-worker'
    or position('vault.decrypted_secrets' in command) > 0) as worker_token_uses_vault
from cron.job
where jobname in (
  'leadpilot-enqueue-due-scans',
  'leadpilot-followup-reminders',
  'leadpilot-intake-rate-limit-cleanup',
  'leadpilot-retry-failed-scans',
  'leadpilot-discovery-edge-worker',
  'leadpilot-discovery-self-heal-watchdog',
  'urbanleads-buyer-request-attempt-cleanup'
)
order by jobname;
