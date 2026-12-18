drop table if exists public.ai_discovery_jobs cascade;
create table public.ai_discovery_jobs (
  id uuid primary key,
  status text not null,
  attempts integer not null default 0,
  max_attempts integer not null default 3,
  scheduled_at timestamptz,
  next_retry_at timestamptz,
  completed_at timestamptz,
  error_message text,
  metadata jsonb not null default '{}'::jsonb
);
