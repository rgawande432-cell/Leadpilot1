-- Recover discovery jobs whose worker invocation disappeared after claiming them.
-- This migration is additive; it does not execute recovery during deployment.
create or replace function public.recover_stale_leadpilot_discovery_jobs(
  p_stale_minutes integer default 20,
  p_limit integer default 10
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_stale_minutes integer := greatest(10, least(120, coalesce(p_stale_minutes, 20)));
  v_limit integer := greatest(1, least(25, coalesce(p_limit, 10)));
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
    for update skip locked
    limit v_limit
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
