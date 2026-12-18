-- Recover discovery jobs whose worker invocation disappeared after claiming them.
-- This migration is additive; it does not execute recovery during deployment.
create or replace function public.recover_stale_leadpilot_discovery_jobs(
  p_stale_minutes integer default 10,
  p_limit integer default 200
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_stale_minutes integer := greatest(5, least(14, coalesce(p_stale_minutes, 10)));
  v_limit integer := greatest(1, least(200, coalesce(p_limit, 200)));
  v_requeued integer := 0;
  v_terminal integer := 0;
begin
  with stale_jobs as (
    select j.id, j.attempts, j.max_attempts, j.started_at
    from public.ai_discovery_jobs j
    where j.status = 'running'
      and j.started_at is not null
      and j.started_at < now() - make_interval(mins => v_stale_minutes)
    order by j.started_at asc
    limit v_limit
    for update skip locked
  ),
  recovered as (
    update public.ai_discovery_jobs j
    set
      status = case when coalesce(s.attempts, 0) < coalesce(s.max_attempts, 3) then 'queued' else 'failed' end,
      started_at = null,
      scheduled_at = now(),
      next_retry_at = case when coalesce(s.attempts, 0) < coalesce(s.max_attempts, 3) then now() else null end,
      completed_at = case when coalesce(s.attempts, 0) < coalesce(s.max_attempts, 3) then null else now() end,
      error_message = case
        when coalesce(s.attempts, 0) < coalesce(s.max_attempts, 3)
          then 'Recovered stale worker claim; same job re-queued without creating a lead.'
        else 'Stale worker claim exhausted its attempt budget; manual investigation required.'
      end,
      metadata = coalesce(j.metadata, '{}'::jsonb) || jsonb_build_object(
        'stale_recovery', jsonb_build_object(
          'recovered_at', now(),
          'stale_minutes', v_stale_minutes,
          'previous_started_at', s.started_at,
          'attempts', s.attempts,
          'max_attempts', s.max_attempts,
          'action', case when coalesce(s.attempts, 0) < coalesce(s.max_attempts, 3) then 'requeued_same_job' else 'terminal_failed' end,
          'creates_crm_lead', false,
          'sends_outreach', false
        )
      )
    from stale_jobs s
    where j.id = s.id
    returning j.status
  )
  select
    count(*) filter (where status = 'queued')::integer,
    count(*) filter (where status = 'failed')::integer
  into v_requeued, v_terminal
  from recovered;

  return jsonb_build_object(
    'requeued', v_requeued,
    'terminal_failed', v_terminal,
    'stale_minutes', v_stale_minutes,
    'limit', v_limit,
    'creates_crm_lead', false,
    'sends_outreach', false
  );
end
$function$;

revoke all on function public.recover_stale_leadpilot_discovery_jobs(integer, integer) from public, anon, authenticated;
grant execute on function public.recover_stale_leadpilot_discovery_jobs(integer, integer) to service_role;

comment on function public.recover_stale_leadpilot_discovery_jobs(integer, integer) is
  'Atomically requeues stale running discovery jobs in place, preserving job and business identity. Jobs at max_attempts become terminal failures. Service-role worker only.';


-- Composite partial indexes keep the bounded historical reconciliation lookup
-- selective as discovery history grows. They cover only terminal watchdog jobs
-- and completed runs, not the active queue.
create index if not exists ai_discovery_runs_completed_reconcile_idx
  on public.ai_discovery_runs (business_id, config_id, started_at)
  where status = 'completed' and completed_at is not null;

create index if not exists ai_discovery_jobs_watchdog_reconcile_idx
  on public.ai_discovery_jobs (business_id, config_id, started_at)
  where status = 'failed'
    and started_at is not null
    and error_message like '%Self-heal watchdog: retry limit reached%';

-- Reconcile historical watchdog failures only when exactly one completed run
-- matches the same business/config and the worker's recorded start time, and
-- that completed run is not shared by another watchdog-failed job.
-- This function is explicit and service-role-only; migration application does not run it.
create or replace function public.reconcile_completed_leadpilot_discovery_jobs(
  p_limit integer default 200
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_limit integer := greatest(1, least(500, coalesce(p_limit, 200)));
  v_scanned integer := 0;
  v_matched integer := 0;
  v_reconciled integer := 0;
begin
  with locked_jobs as (
    select j.id, j.business_id, j.config_id, j.started_at
    from public.ai_discovery_jobs j
    where j.status = 'failed'
      and j.error_message like '%Self-heal watchdog: retry limit reached%'
      and j.started_at is not null
      -- Filter to uniquely matchable jobs before LIMIT so older unmatched jobs
      -- cannot permanently starve later eligible rows across bounded batches.
      and (
        select count(*)
        from public.ai_discovery_runs candidate
        where candidate.business_id = j.business_id
          and candidate.config_id = j.config_id
          and candidate.status = 'completed'
          and candidate.completed_at is not null
          and candidate.started_at >= j.started_at - interval '5 seconds'
          and candidate.started_at <= j.started_at + interval '2 minutes'
          -- A single completed run must not be attributed to two failed jobs.
          and (
            select count(*)
            from public.ai_discovery_jobs competing
            where competing.status = 'failed'
              and competing.error_message like '%Self-heal watchdog: retry limit reached%'
              and competing.started_at is not null
              and competing.business_id = j.business_id
              and competing.config_id = j.config_id
              and candidate.started_at >= competing.started_at - interval '5 seconds'
              and candidate.started_at <= competing.started_at + interval '2 minutes'
          ) = 1
      ) = 1
    order by j.started_at asc
    limit v_limit
    for update skip locked
  ),
  matched_jobs as (
    select l.id, m.run_id, m.run_completed_at
    from locked_jobs l
    cross join lateral (
      select
        count(*)::integer as match_count,
        (array_agg(r.id order by r.started_at))[1] as run_id,
        (array_agg(r.completed_at order by r.started_at))[1] as run_completed_at
      from public.ai_discovery_runs r
      where r.business_id = l.business_id
        and r.config_id = l.config_id
        and r.status = 'completed'
        and r.completed_at is not null
        and r.started_at >= l.started_at - interval '5 seconds'
        and r.started_at <= l.started_at + interval '2 minutes'
        and (
          select count(*)
          from public.ai_discovery_jobs competing
          where competing.status = 'failed'
            and competing.error_message like '%Self-heal watchdog: retry limit reached%'
            and competing.started_at is not null
            and competing.business_id = l.business_id
            and competing.config_id = l.config_id
            and r.started_at >= competing.started_at - interval '5 seconds'
            and r.started_at <= competing.started_at + interval '2 minutes'
        ) = 1
    ) m
    where m.match_count = 1
  ),
  reconciled as (
    update public.ai_discovery_jobs j
    set
      status = 'completed',
      completed_at = m.run_completed_at,
      next_retry_at = null,
      error_message = null,
      metadata = coalesce(j.metadata, '{}'::jsonb) || jsonb_build_object(
        'completed_run_reconciliation', jsonb_build_object(
          'reconciled_at', now(),
          'run_id', m.run_id,
          'match_window_seconds', 120,
          'reason', 'unique_completed_run_for_watchdog_failed_job',
          'creates_crm_lead', false,
          'sends_outreach', false
        )
      )
    from matched_jobs m
    where j.id = m.id
    returning j.id
  )
  select
    (select count(*)::integer from locked_jobs),
    (select count(*)::integer from matched_jobs),
    (select count(*)::integer from reconciled)
  into v_scanned, v_matched, v_reconciled;

  return jsonb_build_object(
    'scanned', v_scanned,
    'unique_completed_run_matches', v_matched,
    'reconciled', v_reconciled,
    'limit', v_limit,
    'creates_crm_lead', false,
    'sends_outreach', false
  );
end
$function$;

revoke all on function public.reconcile_completed_leadpilot_discovery_jobs(integer) from public, anon, authenticated;
grant execute on function public.reconcile_completed_leadpilot_discovery_jobs(integer) to service_role;

comment on function public.reconcile_completed_leadpilot_discovery_jobs(integer) is
  'Reconciles only watchdog-failed discovery jobs with exactly one completed run matching business, config and start time, where the run is not shared by another watchdog-failed job. Service-role only; never creates CRM leads or sends outreach.';
