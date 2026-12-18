-- Persist source-backed locality evidence separately from free-form evidence text.
-- This is audit metadata only; it does not relax location qualification.
alter table public.ai_discovery_signals
  add column if not exists location_evidence jsonb not null default '[]'::jsonb;

alter table public.leadpilot_public_prospects
  add column if not exists location_evidence jsonb not null default '[]'::jsonb;

alter table public.ai_discovery_signals
  drop constraint if exists ai_discovery_signals_location_evidence_array_check;
alter table public.ai_discovery_signals
  add constraint ai_discovery_signals_location_evidence_array_check
  check (jsonb_typeof(location_evidence) = 'array');

alter table public.leadpilot_public_prospects
  drop constraint if exists leadpilot_public_prospects_location_evidence_array_check;
alter table public.leadpilot_public_prospects
  add constraint leadpilot_public_prospects_location_evidence_array_check
  check (jsonb_typeof(location_evidence) = 'array');
