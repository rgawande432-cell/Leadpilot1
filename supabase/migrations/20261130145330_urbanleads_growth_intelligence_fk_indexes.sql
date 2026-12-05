-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261130145330
-- Original migration name: urbanleads_growth_intelligence_fk_indexes

create index if not exists leadpilot_growth_opportunities_run_id_idx on public.leadpilot_growth_opportunities(run_id); create index if not exists leadpilot_growth_experiments_opportunity_id_idx on public.leadpilot_growth_experiments(opportunity_id);
