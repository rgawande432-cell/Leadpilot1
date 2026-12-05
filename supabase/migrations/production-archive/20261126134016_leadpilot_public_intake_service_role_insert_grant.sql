-- Exact SQL archived from production supabase_migrations.schema_migrations.
-- This is the authoritative archival copy; do not replay against production.
-- Original version: 20261126134016
-- Original migration name: leadpilot_public_intake_service_role_insert_grant

grant insert on public.leads to service_role;
