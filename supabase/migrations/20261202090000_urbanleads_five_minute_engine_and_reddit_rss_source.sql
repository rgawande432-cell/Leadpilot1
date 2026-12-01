-- UrbanLeads engine: minute-level scan cadence + disabled community RSS catalog source.
-- Existing active configurations are moved to a 5-minute cycle only after this migration is approved/applied.
alter table public.ai_discovery_configs
  add column if not exists scan_interval_minutes integer not null default 5;

alter table public.ai_discovery_configs
  add constraint ai_discovery_configs_scan_interval_minutes_check
  check (scan_interval_minutes between 5 and 1440);

update public.ai_discovery_configs
set scan_interval_minutes = 5,
    updated_at = now()
where status = 'active';

insert into public.ai_discovery_sources
  (source_key, display_name, source_type, enabled, requires_credentials, terms_reviewed, description)
values
  ('reddit_public_rss', 'Reddit public search RSS', 'approved_api', false, false, false,
   'Adapter implemented but disabled pending source-terms and commercial-use review. If approved, it may surface public posts as unverified signals only; never scrape contact data, auto-contact, or treat RSS items as confirmed enquiries.')
on conflict (source_key) do update
set display_name = excluded.display_name,
    source_type = excluded.source_type,
    enabled = false,
    requires_credentials = false,
    terms_reviewed = false,
    description = excluded.description,
    updated_at = now();

create or replace function public.enqueue_due_discovery_scans()
returns integer
language plpgsql
set search_path to 'public'
as $function$
declare n integer;
begin
 insert into public.ai_discovery_jobs(business_id,config_id,job_type,status,priority,scheduled_at,metadata)
 select c.business_id,c.id,'discovery_scan','queued',50,now(),
        jsonb_build_object('goal',c.goal,'area',c.area,'keywords',c.keywords,
                          'scan_interval_hours',c.scan_interval_hours,
                          'scan_interval_minutes',c.scan_interval_minutes)
 from public.ai_discovery_configs c
 where c.status='active'
 and not exists(select 1 from public.ai_discovery_jobs j
                where j.business_id=c.business_id and j.job_type='discovery_scan'
                  and j.status in ('queued','running') and j.created_at>now()-interval '15 minutes')
 and not exists(select 1 from public.ai_discovery_runs r
                where r.business_id=c.business_id
                  and r.created_at>now()-make_interval(mins=>c.scan_interval_minutes));
 get diagnostics n=row_count;
 return n;
end $function$;

comment on column public.ai_discovery_configs.scan_interval_minutes is
  'Desired automatic discovery scan interval in minutes. Free-source provider rate limits/backoff may delay scans.';
