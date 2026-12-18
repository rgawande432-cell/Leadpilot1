create table public.ai_discovery_signals (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  run_id uuid,
  source_name text,
  source_url text,
  evidence text,
  intent_type text,
  signal_date date,
  score integer,
  verification_status text,
  dedupe_key text
);
create table public.leadpilot_public_prospects (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  signal_id uuid,
  title text,
  source_url text,
  evidence_summary text,
  score integer,
  status text
);
