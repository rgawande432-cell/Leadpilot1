-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261126125157
-- Original migration name: leadpilot_batch2_retry_delay_cast_fix

create or replace function public.schedule_discovery_job_retry()
returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if new.status='failed' and old.status is distinct from 'failed' and new.attempts<new.max_attempts then
  new.next_retry_at=now()+make_interval(mins=>least(60,greatest(2,(2::numeric^new.attempts)::integer)));
 end if;
 return new;
end $$;

