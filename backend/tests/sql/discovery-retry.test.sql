\set ON_ERROR_STOP on
insert into public.ai_discovery_jobs(id,status,attempts,max_attempts,next_retry_at,completed_at,error_message,metadata) values
 ('40000000-0000-4000-8000-000000000001','failed',1,3,null,now(),'terminal failure','{"retry_decision":{"retry":false}}'),
 ('40000000-0000-4000-8000-000000000002','failed',1,3,now()-interval '1 minute',now(),'transient retry due','{"retry_decision":{"retry":true}}'),
 ('40000000-0000-4000-8000-000000000003','failed',1,3,now()+interval '10 minutes',now(),'retry not due','{"retry_decision":{"retry":true}}'),
 ('40000000-0000-4000-8000-000000000004','failed',3,3,now()-interval '1 minute',now(),'retry limit reached','{"retry_decision":{"retry":true}}'),
 ('40000000-0000-4000-8000-000000000005','failed',1,3,now()-interval '1 minute',now(),'legacy row without decision','{}'),
 ('40000000-0000-4000-8000-000000000006','failed',1,3,null,now(),'retry true but no backoff timestamp','{"retry_decision":{"retry":true}}');

do $$
declare requeued integer;
begin
  requeued := public.retry_failed_discovery_jobs();
  if requeued <> 1 then
    raise exception 'Expected exactly one explicitly retryable due job to requeue, got %', requeued;
  end if;
  if not exists(select 1 from public.ai_discovery_jobs where id='40000000-0000-4000-8000-000000000002' and status='queued' and next_retry_at is null and completed_at is null) then
    raise exception 'Eligible retry was not requeued and reset';
  end if;
  if (select status from public.ai_discovery_jobs where id='40000000-0000-4000-8000-000000000001') <> 'failed' then
    raise exception 'Terminal failure with retry=false was incorrectly requeued';
  end if;
  if (select status from public.ai_discovery_jobs where id='40000000-0000-4000-8000-000000000003') <> 'failed' then
    raise exception 'Future retry was requeued before its backoff expired';
  end if;
  if (select status from public.ai_discovery_jobs where id='40000000-0000-4000-8000-000000000004') <> 'failed' then
    raise exception 'Job at retry limit was incorrectly requeued';
  end if;
  if (select status from public.ai_discovery_jobs where id='40000000-0000-4000-8000-000000000005') <> 'failed' then
    raise exception 'Legacy row without an explicit retry decision was requeued';
  end if;
  if (select status from public.ai_discovery_jobs where id='40000000-0000-4000-8000-000000000006') <> 'failed' then
    raise exception 'Retry decision without a due timestamp was requeued';
  end if;
end $$;
