-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261126124103
-- Original migration name: leadpilot_intake_rate_limit_cleanup

select cron.schedule('leadpilot-intake-rate-limit-cleanup','0 3 * * *','delete from public.leadpilot_intake_rate_limits where created_at < now() - interval ''2 days'';');
