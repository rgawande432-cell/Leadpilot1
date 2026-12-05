-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261130145111
-- Original migration name: urbanleads_growth_intelligence_v1

create table if not exists public.leadpilot_growth_opportunities (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 run_id uuid null references public.ai_discovery_runs(id) on delete set null,
 theme text not null,
 title text not null,
 summary text not null default '',
 quality_score integer not null default 0 check (quality_score between 0 and 100),
 signal_count integer not null default 0 check (signal_count >= 0),
 evidence_urls jsonb not null default '[]'::jsonb,
 recommended_action text not null default '',
 status text not null default 'new' check (status in ('new','reviewed','dismissed','actioned')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists leadpilot_growth_opportunities_business_created_idx on public.leadpilot_growth_opportunities(business_id,created_at desc);
create table if not exists public.leadpilot_growth_experiments (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 opportunity_id uuid null references public.leadpilot_growth_opportunities(id) on delete set null,
 hypothesis text not null,
 channel text not null default 'Organic social',
 variants jsonb not null default '[]'::jsonb,
 status text not null default 'draft' check (status in ('draft','approved','active','completed','cancelled')),
 results jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists leadpilot_growth_experiments_business_created_idx on public.leadpilot_growth_experiments(business_id,created_at desc);
alter table public.leadpilot_growth_opportunities enable row level security;
alter table public.leadpilot_growth_experiments enable row level security;
drop policy if exists leadpilot_growth_opportunities_owner_select on public.leadpilot_growth_opportunities;
create policy leadpilot_growth_opportunities_owner_select on public.leadpilot_growth_opportunities for select to authenticated using (exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=(select auth.uid())));
drop policy if exists leadpilot_growth_opportunities_owner_insert on public.leadpilot_growth_opportunities;
create policy leadpilot_growth_opportunities_owner_insert on public.leadpilot_growth_opportunities for insert to authenticated with check (exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=(select auth.uid())));
drop policy if exists leadpilot_growth_opportunities_owner_update on public.leadpilot_growth_opportunities;
create policy leadpilot_growth_opportunities_owner_update on public.leadpilot_growth_opportunities for update to authenticated using (exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=(select auth.uid()))) with check (exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=(select auth.uid())));
drop policy if exists leadpilot_growth_opportunities_owner_delete on public.leadpilot_growth_opportunities;
create policy leadpilot_growth_opportunities_owner_delete on public.leadpilot_growth_opportunities for delete to authenticated using (exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=(select auth.uid())));
drop policy if exists leadpilot_growth_experiments_owner_select on public.leadpilot_growth_experiments;
create policy leadpilot_growth_experiments_owner_select on public.leadpilot_growth_experiments for select to authenticated using (exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=(select auth.uid())));
drop policy if exists leadpilot_growth_experiments_owner_insert on public.leadpilot_growth_experiments;
create policy leadpilot_growth_experiments_owner_insert on public.leadpilot_growth_experiments for insert to authenticated with check (exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=(select auth.uid())));
drop policy if exists leadpilot_growth_experiments_owner_update on public.leadpilot_growth_experiments;
create policy leadpilot_growth_experiments_owner_update on public.leadpilot_growth_experiments for update to authenticated using (exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=(select auth.uid()))) with check (exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=(select auth.uid())));
drop policy if exists leadpilot_growth_experiments_owner_delete on public.leadpilot_growth_experiments;
create policy leadpilot_growth_experiments_owner_delete on public.leadpilot_growth_experiments for delete to authenticated using (exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=(select auth.uid())));

