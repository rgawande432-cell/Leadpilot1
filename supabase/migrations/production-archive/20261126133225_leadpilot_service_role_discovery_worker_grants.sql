-- Exact SQL archived from production supabase_migrations.schema_migrations.
-- This is the authoritative archival copy; do not replay against production.
-- Original version: 20261126133225
-- Original migration name: leadpilot_service_role_discovery_worker_grants

grant select on public.businesses,public.ai_discovery_configs,public.ai_discovery_sources,public.leads to service_role;
grant select,insert,update on public.ai_discovery_jobs,public.ai_discovery_runs,public.ai_discovery_signals to service_role;
grant select on public.ai_discovery_sources to authenticated;
