-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261126125150
-- Original migration name: leadpilot_batch2_discovery_retry_queue

create or replace function public.retry_failed_discovery_jobs()
returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare n integer;
begin
 update public.ai_discovery_jobs
 set status='queued',scheduled_at=now(),next_retry_at=null,completed_at=null,
     error_message=coalesce(error_message,'')||' | Auto-requeued after retry delay'
 where status='failed' and attempts<max_attempts
   and (next_retry_at is null or next_retry_at<=now());
 get diagnostics n=row_count;
 return n;
end $$;
revoke all on function public.retry_failed_discovery_jobs() from public,anon,authenticated;
create or replace function public.schedule_discovery_job_retry()
returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if new.status='failed' and old.status is distinct from 'failed' and new.attempts<new.max_attempts then
  new.next_retry_at=now()+make_interval(mins=>least(60,greatest(2,2^new.attempts)));
 end if;
 return new;
end $$;
drop trigger if exists leadpilot_discovery_retry_delay on public.ai_discovery_jobs;
create trigger leadpilot_discovery_retry_delay before update on public.ai_discovery_jobs for each row execute function public.schedule_discovery_job_retry();
select cron.schedule('leadpilot-retry-failed-scans','*/10 * * * *','select public.retry_failed_discovery_jobs();');

