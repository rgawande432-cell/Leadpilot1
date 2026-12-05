-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261126123906
-- Original migration name: leadpilot_persistent_campaign_drafts

create table if not exists public.leadpilot_campaign_drafts (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 topic text not null,
 audience text,
 message text,
 channel text not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists leadpilot_campaign_drafts_business_idx on public.leadpilot_campaign_drafts(business_id,created_at desc);
alter table public.leadpilot_campaign_drafts enable row level security;
drop policy if exists "Owner manages campaign drafts" on public.leadpilot_campaign_drafts;
create policy "Owner manages campaign drafts" on public.leadpilot_campaign_drafts for all to authenticated using (exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=auth.uid())) with check (exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=auth.uid()));

