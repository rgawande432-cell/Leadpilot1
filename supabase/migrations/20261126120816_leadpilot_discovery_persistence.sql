-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261126120816
-- Original migration name: leadpilot_discovery_persistence


create table if not exists public.ai_discovery_configs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null unique references public.businesses(id) on delete cascade,
  goal text not null check (goal in ('leads','enquiries','sales')),
  area text not null,
  status text not null default 'active' check (status in ('active','paused')),
  scan_interval_hours integer not null default 4 check (scan_interval_hours between 1 and 24),
  keywords text[] not null default '{}',
  sources text[] not null default '{}',
  activated_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.ai_discovery_configs enable row level security;
drop policy if exists "Owners manage discovery config" on public.ai_discovery_configs;
create policy "Owners manage discovery config" on public.ai_discovery_configs
for all to authenticated
using (exists (select 1 from public.businesses b where b.id=business_id and b.owner_user_id=(select auth.uid())))
with check (exists (select 1 from public.businesses b where b.id=business_id and b.owner_user_id=(select auth.uid())));

create table if not exists public.ai_discovery_runs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  config_id uuid references public.ai_discovery_configs(id) on delete set null,
  status text not null default 'queued' check (status in ('queued','running','completed','failed','skipped')),
  started_at timestamptz,
  completed_at timestamptz,
  source_name text,
  signals_found integer not null default 0,
  leads_created integer not null default 0,
  error_summary text,
  created_at timestamptz not null default now()
);
alter table public.ai_discovery_runs enable row level security;
drop policy if exists "Owners read discovery runs" on public.ai_discovery_runs;
create policy "Owners read discovery runs" on public.ai_discovery_runs
for select to authenticated
using (exists (select 1 from public.businesses b where b.id=business_id and b.owner_user_id=(select auth.uid())));

create table if not exists public.ai_discovery_signals (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  run_id uuid references public.ai_discovery_runs(id) on delete set null,
  source_name text not null,
  source_url text not null,
  evidence text not null,
  intent_type text not null check (intent_type in ('explicit','question','research')),
  signal_date date not null default current_date,
  score integer not null default 0 check (score between 0 and 100),
  verification_status text not null default 'pending' check (verification_status in ('pending','verified','rejected')),
  dedupe_key text,
  created_at timestamptz not null default now(),
  unique (business_id, dedupe_key)
);
alter table public.ai_discovery_signals enable row level security;
drop policy if exists "Owners manage discovery signals" on public.ai_discovery_signals;
create policy "Owners manage discovery signals" on public.ai_discovery_signals
for all to authenticated
using (exists (select 1 from public.businesses b where b.id=business_id and b.owner_user_id=(select auth.uid())))
with check (exists (select 1 from public.businesses b where b.id=business_id and b.owner_user_id=(select auth.uid())));

