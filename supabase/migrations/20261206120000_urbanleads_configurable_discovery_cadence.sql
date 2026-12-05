-- UrbanLeads configurable discovery cadence.
-- Restore each existing business to its prior hours-based cadence, including fresh environments
-- where the older candidate migration set every active config to 5 minutes. This one-time
-- backfill is intentionally explicit; after rollout, dashboard selections are stored in minutes.
-- A business owner can choose 5/15/30/60/240 minutes in the dashboard.

alter table public.ai_discovery_configs
  add column if not exists scan_interval_minutes integer;

update public.ai_discovery_configs
set scan_interval_minutes = greatest(5, least(1440, coalesce(scan_interval_hours, 1) * 60));

alter table public.ai_discovery_configs
  alter column scan_interval_minutes set default 60,
  alter column scan_interval_minutes set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'ai_discovery_configs_scan_interval_minutes_check'
      and conrelid = 'public.ai_discovery_configs'::regclass
  ) then
    alter table public.ai_discovery_configs
      add constraint ai_discovery_configs_scan_interval_minutes_check
      check (scan_interval_minutes between 5 and 1440);
  end if;
end
$$;

comment on column public.ai_discovery_configs.scan_interval_minutes is
  'Per-business discovery cadence in minutes (5 to 1440). Provider rate limits and backoff may delay actual execution.';

create or replace function public.enqueue_due_discovery_scans()
returns integer
language plpgsql
set search_path to 'public'
as $function$
declare
  n integer;
begin
  insert into public.ai_discovery_jobs
    (business_id, config_id, job_type, status, priority, scheduled_at, metadata)
  select
    c.business_id,
    c.id,
    'discovery_scan',
    'queued',
    50,
    now(),
    jsonb_build_object(
      'goal', c.goal,
      'area', c.area,
      'keywords', c.keywords,
      'scan_interval_hours', c.scan_interval_hours,
      'scan_interval_minutes', c.scan_interval_minutes
    )
  from public.ai_discovery_configs c
  where c.status = 'active'
    and not exists (
      select 1
      from public.ai_discovery_jobs j
      where j.business_id = c.business_id
        and j.job_type = 'discovery_scan'
        and j.status in ('queued', 'running')
        and j.created_at > now() - interval '2 hours'
    )
    and not exists (
      select 1
      from public.ai_discovery_runs r
      where r.business_id = c.business_id
        and r.created_at > now() - make_interval(mins => c.scan_interval_minutes)
    );

  get diagnostics n = row_count;
  return n;
end
$function$;

comment on function public.enqueue_due_discovery_scans() is
  'Enqueues active business discovery jobs when each business cadence in scan_interval_minutes is due. The cron may call this more frequently; it does not imply each business is scanned on every cron tick.';

-- This scheduler is invoked by the trusted database cron, not directly by browser clients.
revoke all on function public.enqueue_due_discovery_scans() from public, anon, authenticated;
grant execute on function public.enqueue_due_discovery_scans() to service_role;
