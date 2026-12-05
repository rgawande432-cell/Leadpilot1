-- Exact SQL archived from production supabase_migrations.schema_migrations.
-- This is the authoritative archival copy; do not replay against production.
-- Original version: 20261126133328
-- Original migration name: leadpilot_remove_legacy_internal_scan_consumer

do $$
declare v_job bigint;
begin
 select jobid into v_job from cron.job where jobname='leadpilot-process-queued-scans';
 if v_job is not null then perform cron.unschedule(v_job); end if;
end $$;
