-- Requeue only failures that the worker explicitly marked retryable and whose backoff expired.
-- Terminal failures (including no-query/no-provider and exhausted retries) must stay failed.
create or replace function public.retry_failed_discovery_jobs()
returns integer
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  n integer;
begin
  update public.ai_discovery_jobs
  set status = 'queued',
      scheduled_at = now(),
      next_retry_at = null,
      completed_at = null,
      error_message = coalesce(error_message, '') || ' | Auto-requeued after approved retry delay'
  where status = 'failed'
    and attempts < coalesce(max_attempts, 3)
    and next_retry_at is not null
    and next_retry_at <= now()
    and coalesce(metadata #>> '{retry_decision,retry}', 'false') = 'true';

  get diagnostics n = row_count;
  return n;
end
$function$;

-- The retry mutator is privileged; do not leave the default PUBLIC EXECUTE grant in place.
revoke all on function public.retry_failed_discovery_jobs() from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.retry_failed_discovery_jobs() to service_role';
  end if;
end
$$;
