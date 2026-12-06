-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261126124057
-- Original migration name: leadpilot_public_intake_rate_limit_table

create table if not exists public.leadpilot_intake_rate_limits (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 contact_hash text not null,
 created_at timestamptz not null default now()
);
create index if not exists leadpilot_intake_rate_limits_lookup on public.leadpilot_intake_rate_limits(business_id,contact_hash,created_at desc);
alter table public.leadpilot_intake_rate_limits enable row level security;
drop policy if exists "No direct client access to intake rate limits" on public.leadpilot_intake_rate_limits;
create policy "No direct client access to intake rate limits" on public.leadpilot_intake_rate_limits for all to authenticated using (false) with check (false);

