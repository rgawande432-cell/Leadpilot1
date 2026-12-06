-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261126123957
-- Original migration name: leadpilot_content_studio_saved_drafts

create table if not exists public.leadpilot_content_drafts (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 title text not null,
 content text not null,
 channel text not null default 'Organic social',
 status text not null default 'draft' check(status in ('draft','published')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists leadpilot_content_drafts_business_idx on public.leadpilot_content_drafts(business_id,created_at desc);
alter table public.leadpilot_content_drafts enable row level security;
drop policy if exists "Owner manages content drafts" on public.leadpilot_content_drafts;
create policy "Owner manages content drafts" on public.leadpilot_content_drafts for all to authenticated using (exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=auth.uid())) with check (exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=auth.uid()));

