-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261126123047
-- Original migration name: leadpilot_core_engine_scheduler

create extension if not exists pg_cron with schema pg_catalog; select cron.schedule('leadpilot-enqueue-due-scans','*/30 * * * *',$$select public.enqueue_due_discovery_scans();$$);
