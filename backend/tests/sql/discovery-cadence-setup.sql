create table public.ai_discovery_configs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  status text not null,
  scan_interval_hours integer not null default 1,
  scan_interval_minutes integer not null default 60,
  updated_at timestamptz not null default now()
);
insert into public.ai_discovery_configs(business_id,status,scan_interval_hours,scan_interval_minutes)
values(gen_random_uuid(),'active',1,60),(gen_random_uuid(),'paused',1,60);
