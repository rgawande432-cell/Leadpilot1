-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261128175912
-- Original migration name: grant_service_role_discovery_source_health

grant select, insert, update, delete on table public.ai_discovery_source_health to service_role;
