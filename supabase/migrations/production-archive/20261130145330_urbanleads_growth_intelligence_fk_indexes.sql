-- Exact SQL archived from production supabase_migrations.schema_migrations.
-- This is the authoritative archival copy; do not replay against production.
-- Original version: 20261130145330
-- Original migration name: urbanleads_growth_intelligence_fk_indexes

create index if not exists leadpilot_growth_opportunities_run_id_idx on public.leadpilot_growth_opportunities(run_id); create index if not exists leadpilot_growth_experiments_opportunity_id_idx on public.leadpilot_growth_experiments(opportunity_id);
