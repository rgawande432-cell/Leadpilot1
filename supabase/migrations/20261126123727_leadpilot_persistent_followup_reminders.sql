-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261126123727
-- Original migration name: leadpilot_persistent_followup_reminders

create table if not exists public.leadpilot_followups (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 lead_id uuid references public.leads(id) on delete set null,
 lead_reference text not null,
 due_at timestamptz not null,
 note text,
 completed_at timestamptz,
 created_at timestamptz not null default now()
);
create index if not exists leadpilot_followups_due_idx on public.leadpilot_followups(business_id,due_at);
alter table public.leadpilot_followups enable row level security;
drop policy if exists "Owner manages followups" on public.leadpilot_followups;
create policy "Owner manages followups" on public.leadpilot_followups for all to authenticated using (exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=auth.uid())) with check (exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=auth.uid()));

