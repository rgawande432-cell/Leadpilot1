create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create table public.businesses (
  id uuid primary key,
  owner_user_id uuid not null,
  name text not null,
  business_type text,
  niche text,
  services text[] not null default '{}'
);
create table public.ai_discovery_configs (
  id uuid primary key,
  business_id uuid not null references public.businesses(id),
  goal text not null,
  area text not null,
  status text not null,
  scan_interval_hours integer not null default 24,
  scan_interval_minutes integer not null default 1440,
  keywords text[] not null default '{}'
);
create table public.ai_discovery_jobs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id),
  config_id uuid references public.ai_discovery_configs(id),
  job_type text not null,
  status text not null,
  priority integer not null,
  scheduled_at timestamptz not null,
  started_at timestamptz,
  completed_at timestamptz,
  next_retry_at timestamptz,
  error_message text,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create table public.ai_discovery_runs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id),
  config_id uuid references public.ai_discovery_configs(id),
  status text not null,
  created_at timestamptz not null default now()
);
