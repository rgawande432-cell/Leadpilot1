-- UrbanLeads AI Agent Factory foundation.
-- Branch-only migration: production remains unchanged until reviewed and approved.

create table if not exists public.urbanleads_ai_agents (
  id text primary key check (id ~ '^[a-z][a-z0-9_]{2,63}$'),
  name text not null check (length(name) between 2 and 100),
  description text not null check (length(description) between 10 and 500),
  capability text not null check (length(capability) between 2 and 80),
  lifecycle_status text not null default 'planned'
    check (lifecycle_status in ('planned', 'available', 'disabled')),
  execution_mode text not null default 'read_only'
    check (execution_mode in ('read_only', 'write_scoped', 'human_approval')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.urbanleads_ai_agent_runs (
  id uuid primary key default gen_random_uuid(),
  agent_id text not null references public.urbanleads_ai_agents(id),
  business_id uuid not null references public.businesses(id) on delete cascade,
  requested_by uuid not null references auth.users(id) on delete restrict,
  status text not null default 'queued'
    check (status in ('queued', 'running', 'succeeded', 'failed')),
  input jsonb not null default '{}'::jsonb check (jsonb_typeof(input) = 'object'),
  output jsonb check (output is null or jsonb_typeof(output) = 'object'),
  error_code text check (error_code is null or length(error_code) <= 80),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  check (
    (status in ('queued', 'running') and completed_at is null)
    or (status in ('succeeded', 'failed') and completed_at is not null)
  )
);

create table if not exists public.urbanleads_ai_agent_run_events (
  id bigint generated always as identity primary key,
  run_id uuid not null references public.urbanleads_ai_agent_runs(id) on delete cascade,
  event_type text not null check (event_type in ('accepted', 'started', 'progress', 'completed', 'failed')),
  detail jsonb not null default '{}'::jsonb check (jsonb_typeof(detail) = 'object'),
  created_at timestamptz not null default now()
);

alter table public.urbanleads_ai_agents enable row level security;
alter table public.urbanleads_ai_agent_runs enable row level security;
alter table public.urbanleads_ai_agent_run_events enable row level security;

revoke all on public.urbanleads_ai_agents from anon, authenticated;
revoke all on public.urbanleads_ai_agent_runs from anon, authenticated;
revoke all on public.urbanleads_ai_agent_run_events from anon, authenticated;
grant all on public.urbanleads_ai_agents to service_role;
grant all on public.urbanleads_ai_agent_runs to service_role;
grant all on public.urbanleads_ai_agent_run_events to service_role;
grant usage, select on sequence public.urbanleads_ai_agent_run_events_id_seq to service_role;

create index if not exists urbanleads_ai_agent_runs_business_created_idx
  on public.urbanleads_ai_agent_runs(business_id, created_at desc);
create index if not exists urbanleads_ai_agent_runs_agent_status_idx
  on public.urbanleads_ai_agent_runs(agent_id, status, created_at desc);
create index if not exists urbanleads_ai_agent_events_run_created_idx
  on public.urbanleads_ai_agent_run_events(run_id, created_at);

insert into public.urbanleads_ai_agents (id, name, description, capability, lifecycle_status, execution_mode)
values
  ('lead_quality_audit', 'Lead Quality Audit Agent', 'Runs a read-only audit of discovery and CRM outcomes for one owned business.', 'lead_quality', 'available', 'read_only'),
  ('research_agent', 'Research Agent', 'Collects and summarizes permitted public research evidence.', 'research', 'planned', 'read_only'),
  ('buyer_intent_agent', 'Buyer Intent Agent', 'Classifies explicit buyer intent using source evidence and qualification rules.', 'buyer_intent', 'planned', 'read_only'),
  ('lead_discovery_agent', 'Lead Discovery Agent', 'Coordinates approved public discovery sources and queues evidence for review.', 'lead_discovery', 'planned', 'read_only'),
  ('lead_verification_agent', 'Lead Verification Agent', 'Supports human-reviewed verification of candidate source evidence.', 'lead_verification', 'planned', 'human_approval'),
  ('lead_scoring_agent', 'Lead Scoring Agent', 'Ranks qualified candidates using explainable evidence signals.', 'lead_scoring', 'planned', 'read_only'),
  ('market_intelligence_agent', 'Market Intelligence Agent', 'Analyzes aggregated demand and market signals.', 'market_intelligence', 'planned', 'read_only'),
  ('business_intelligence_agent', 'Business Intelligence Agent', 'Summarizes business performance and operational metrics.', 'business_intelligence', 'planned', 'read_only'),
  ('sales_agent', 'Sales Agent', 'Prepares owner-approved sales response suggestions.', 'sales', 'planned', 'human_approval'),
  ('crm_automation_agent', 'CRM Automation Agent', 'Supports scoped CRM workflow automation with owner controls.', 'crm_automation', 'planned', 'human_approval'),
  ('seo_agent', 'SEO Agent', 'Analyzes site and content discoverability.', 'seo', 'planned', 'read_only'),
  ('content_agent', 'Content Agent', 'Creates draft content for owner review.', 'content', 'planned', 'human_approval'),
  ('reporting_agent', 'Reporting Agent', 'Builds evidence-backed business reports.', 'reporting', 'planned', 'read_only'),
  ('quality_control_agent', 'Quality Control Agent', 'Checks outputs against policy, evidence and regression criteria.', 'quality_control', 'planned', 'read_only'),
  ('agent_orchestrator', 'Agent Orchestrator', 'Coordinates approved agent runs and records execution lineage.', 'orchestration', 'planned', 'read_only')
on conflict (id) do update set
  name = excluded.name,
  description = excluded.description,
  capability = excluded.capability,
  lifecycle_status = excluded.lifecycle_status,
  execution_mode = excluded.execution_mode,
  updated_at = now();
