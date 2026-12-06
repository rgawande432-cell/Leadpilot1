-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261126125958
-- Original migration name: leadpilot_public_intake_rate_rpc_service_role_grant

grant execute on function public.leadpilot_check_intake_rate(uuid,text,integer,integer) to service_role;
