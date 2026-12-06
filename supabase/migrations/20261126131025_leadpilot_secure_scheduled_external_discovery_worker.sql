-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261126131025
-- Original migration name: leadpilot_secure_scheduled_external_discovery_worker


create extension if not exists pg_net with schema extensions;

create or replace function public.claim_leadpilot_discovery_jobs(p_limit integer default 5)
returns setof public.ai_discovery_jobs
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  return query
  with claimed as (
    select j.id
    from public.ai_discovery_jobs j
    where j.status='queued'
      and j.scheduled_at<=now()
      and (j.next_retry_at is null or j.next_retry_at<=now())
    order by j.priority desc,j.scheduled_at asc
    limit greatest(1,least(coalesce(p_limit,5),10))
    for update skip locked
  )
  update public.ai_discovery_jobs j
  set status='running',started_at=now(),attempts=coalesce(j.attempts,0)+1,error_message=null
  from claimed c
  where j.id=c.id
  returning j.*;
end;
$$;
revoke all on function public.claim_leadpilot_discovery_jobs(integer) from public,anon,authenticated;
grant execute on function public.claim_leadpilot_discovery_jobs(integer) to service_role;

create or replace function public.verify_leadpilot_discovery_worker_token(p_token text)
returns boolean
language sql
security definer
set search_path = public, vault, pg_temp
as $$
  select coalesce(exists(
    select 1 from vault.decrypted_secrets
    where name='leadpilot-discovery-worker-token'
      and decrypted_secret=p_token
  ),false);
$$;
revoke all on function public.verify_leadpilot_discovery_worker_token(text) from public,anon,authenticated;
grant execute on function public.verify_leadpilot_discovery_worker_token(text) to service_role;

do $$
begin
  if not exists(select 1 from vault.secrets where name='leadpilot-discovery-worker-token') then
    perform vault.create_secret(encode(gen_random_bytes(32),'hex'),'leadpilot-discovery-worker-token','Private token used only by the scheduled discovery worker');
  end if;
end $$;

select cron.unschedule('leadpilot-discovery-edge-worker') where exists(select 1 from cron.job where jobname='leadpilot-discovery-edge-worker');
select cron.schedule(
  'leadpilot-discovery-edge-worker',
  '*/5 * * * *',
  $job$
    select net.http_post(
      url:='https://hbuttmjdlzqwxlqdkgca.supabase.co/functions/v1/leadpilot-discovery-worker',
      headers:=jsonb_build_object(
        'Content-Type','application/json',
        'x-leadpilot-worker-token',(select decrypted_secret from vault.decrypted_secrets where name='leadpilot-discovery-worker-token')
      ),
      body:='{}'::jsonb,
      timeout_milliseconds:=60000
    );
  $job$
);

