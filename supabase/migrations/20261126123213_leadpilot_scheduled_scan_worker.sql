-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261126123213
-- Original migration name: leadpilot_scheduled_scan_worker

create or replace function public.process_queued_discovery_jobs()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  j record;
  cfg record;
  run_id uuid;
  lead_count integer;
  signal_count integer;
  sources jsonb;
  report jsonb;
  processed integer := 0;
  now_ts timestamptz := now();
begin
  for j in
    select * from public.ai_discovery_jobs
    where status = 'queued'
      and scheduled_at <= now_ts
      and (next_retry_at is null or next_retry_at <= now_ts)
    order by priority desc, scheduled_at asc
    limit 20
    for update skip locked
  loop
    select * into cfg from public.ai_discovery_configs
      where business_id=j.business_id and status='active' limit 1;
    if cfg.id is null then
      update public.ai_discovery_jobs set status='cancelled', completed_at=now_ts,
        error_message='No active discovery configuration' where id=j.id;
      continue;
    end if;
    update public.ai_discovery_jobs set status='running', started_at=now_ts,
      attempts=coalesce(attempts,0)+1 where id=j.id;
    insert into public.ai_discovery_runs(business_id,config_id,status,started_at,source_name)
      values(j.business_id,cfg.id,'running',now_ts,'Scheduled internal-source scan')
      returning id into run_id;
    select count(*) into lead_count from public.leads where business_id=j.business_id;
    select count(*) into signal_count from public.ai_discovery_signals
      where business_id=j.business_id and verification_status='verified';
    select coalesce(jsonb_agg(jsonb_build_object('display_name',display_name,'source_key',source_key)), '[]'::jsonb)
      into sources from public.ai_discovery_sources
      where enabled=true and (source_type in ('business_owned','manual_review'))
        and requires_credentials=false and terms_reviewed=true;
    report := jsonb_build_object(
      'existing_real_enquiries',coalesce(lead_count,0),
      'verified_intent_signals',coalesce(signal_count,0),
      'available_source_types',coalesce(sources,'[]'::jsonb),
      'external_connectors_not_ready',true,
      'note','Scheduled worker processed internal/owned data only; no external web/social discovery or synthetic leads.'
    );
    update public.ai_discovery_runs set status='completed',completed_at=now_ts,
      signals_found=coalesce(signal_count,0),leads_created=0,
      source_name='Scheduled internal-source scan',error_summary='No external source discovery; internal data only'
      where id=run_id;
    update public.ai_discovery_jobs set status='completed',completed_at=now_ts,
      metadata=coalesce(metadata,'{}'::jsonb)||jsonb_build_object('report',report)
      where id=j.id;
    processed := processed + 1;
  end loop;
  return processed;
end $$;
revoke all on function public.process_queued_discovery_jobs() from public, anon, authenticated;
select cron.schedule('leadpilot-process-queued-scans','*/5 * * * *','select public.process_queued_discovery_jobs();');

