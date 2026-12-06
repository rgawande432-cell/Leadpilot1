-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261126121022
-- Original migration name: leadpilot_discovery_job_queue_and_sources


create table if not exists public.ai_discovery_jobs(
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 config_id uuid references public.ai_discovery_configs(id) on delete set null,
 job_type text not null default 'discovery_scan' check(job_type in ('discovery_scan','source_health_check','reverify_signals')),
 status text not null default 'queued' check(status in ('queued','running','completed','failed','cancelled')),
 priority integer not null default 50 check(priority between 1 and 100),
 attempts integer not null default 0,
 max_attempts integer not null default 3,
 scheduled_at timestamptz not null default now(),
 started_at timestamptz,
 completed_at timestamptz,
 next_retry_at timestamptz,
 error_message text,
 metadata jsonb not null default '{}',
 created_at timestamptz not null default now()
);
create index if not exists ai_discovery_jobs_queue_idx on public.ai_discovery_jobs(status,priority desc,scheduled_at);
create index if not exists ai_discovery_jobs_business_idx on public.ai_discovery_jobs(business_id,created_at desc);
alter table public.ai_discovery_jobs enable row level security;
drop policy if exists "Owners read discovery jobs" on public.ai_discovery_jobs;
create policy "Owners read discovery jobs" on public.ai_discovery_jobs for select to authenticated using (exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=(select auth.uid())));
grant select on public.ai_discovery_jobs to authenticated;

create table if not exists public.ai_discovery_sources(
 id uuid primary key default gen_random_uuid(),
 source_key text not null unique,
 display_name text not null,
 source_type text not null check(source_type in ('approved_api','business_owned','opt_in','manual_review')),
 enabled boolean not null default false,
 requires_credentials boolean not null default true,
 terms_reviewed boolean not null default false,
 description text not null default '',
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
alter table public.ai_discovery_sources enable row level security;
drop policy if exists "Authenticated read source catalog" on public.ai_discovery_sources;
create policy "Authenticated read source catalog" on public.ai_discovery_sources for select to authenticated using (true);
grant select on public.ai_discovery_sources to authenticated;
insert into public.ai_discovery_sources(source_key,display_name,source_type,enabled,requires_credentials,terms_reviewed,description)
values
 ('business_enquiries','Business-owned enquiry form','business_owned',true,false,true,'Inbound enquiries submitted directly through a business public enquiry form.'),
 ('manual_verified_signal','Manual verified intent signal','manual_review',true,false,true,'A business owner manually records a genuine public signal with source evidence.'),
 ('approved_integrations','Approved third-party integrations','approved_api',false,true,false,'Connector not active; requires integration credentials and source terms review.'),
 ('opt_in_channels','Opt-in customer channels','opt_in',false,true,false,'Connector not active; requires business account connection and customer consent.')
on conflict(source_key) do nothing;

create table if not exists public.ai_discovery_source_health(
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 source_key text not null references public.ai_discovery_sources(source_key),
 last_checked_at timestamptz,
 last_success_at timestamptz,
 consecutive_failures integer not null default 0,
 status text not null default 'not_connected' check(status in ('healthy','degraded','failed','not_connected','disabled')),
 notes text not null default '',
 unique(business_id,source_key)
);
alter table public.ai_discovery_source_health enable row level security;
drop policy if exists "Owners manage source health" on public.ai_discovery_source_health;
create policy "Owners manage source health" on public.ai_discovery_source_health for all to authenticated
using(exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=(select auth.uid())))
with check(exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=(select auth.uid())));

create or replace function public.enqueue_discovery_scan(p_business_id uuid)
returns uuid language plpgsql security invoker set search_path=public
as $$
declare cfg public.ai_discovery_configs; jid uuid;
begin
 select * into cfg from public.ai_discovery_configs where business_id=p_business_id and status='active';
 if not found then raise exception 'No active discovery configuration'; end if;
 if not exists(select 1 from public.businesses b where b.id=p_business_id and b.owner_user_id=(select auth.uid())) then raise exception 'Not authorized'; end if;
 if exists(select 1 from public.ai_discovery_jobs j where j.business_id=p_business_id and j.job_type='discovery_scan' and j.status in ('queued','running') and j.created_at>now()-interval '2 hours') then
   raise exception 'A scan is already queued or running recently';
 end if;
 insert into public.ai_discovery_jobs(business_id,config_id,job_type,status,priority,scheduled_at,metadata)
 values(p_business_id,cfg.id,'discovery_scan','queued',75,now(),jsonb_build_object('goal',cfg.goal,'area',cfg.area,'keywords',cfg.keywords,'scan_interval_hours',cfg.scan_interval_hours))
 returning id into jid;
 return jid;
end $$;
grant execute on function public.enqueue_discovery_scan(uuid) to authenticated;

create or replace function public.enqueue_due_discovery_scans()
returns integer language plpgsql security invoker set search_path=public
as $$
declare n integer;
begin
 insert into public.ai_discovery_jobs(business_id,config_id,job_type,status,priority,scheduled_at,metadata)
 select c.business_id,c.id,'discovery_scan','queued',50,now(),jsonb_build_object('goal',c.goal,'area',c.area,'keywords',c.keywords,'scan_interval_hours',c.scan_interval_hours)
 from public.ai_discovery_configs c
 where c.status='active'
 and not exists(select 1 from public.ai_discovery_jobs j where j.business_id=c.business_id and j.job_type='discovery_scan' and j.status in ('queued','running') and j.created_at>now()-interval '2 hours')
 and not exists(select 1 from public.ai_discovery_runs r where r.business_id=c.business_id and r.created_at>now()-make_interval(hours=>c.scan_interval_hours));
 get diagnostics n=row_count;
 return n;
end $$;

