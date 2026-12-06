-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261128175012
-- Original migration name: lock_auto_discovery_trigger_function

revoke execute on function public.auto_activate_discovery_for_business() from public, anon, authenticated;
