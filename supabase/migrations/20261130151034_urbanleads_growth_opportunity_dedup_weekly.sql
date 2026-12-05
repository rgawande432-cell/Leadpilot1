-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261130151034
-- Original migration name: urbanleads_growth_opportunity_dedup_weekly

alter table public.leadpilot_growth_opportunities add column if not exists fingerprint text;
alter table public.leadpilot_growth_opportunities add column if not exists last_seen_at timestamptz not null default now();
update public.leadpilot_growth_opportunities set fingerprint=business_id::text||':'||theme||':'||to_char(created_at at time zone 'UTC','IYYY-IW') where fingerprint is null;
create unique index if not exists leadpilot_growth_opportunities_fingerprint_uidx on public.leadpilot_growth_opportunities(fingerprint);
create index if not exists leadpilot_growth_opportunities_last_seen_idx on public.leadpilot_growth_opportunities(business_id,last_seen_at desc);
