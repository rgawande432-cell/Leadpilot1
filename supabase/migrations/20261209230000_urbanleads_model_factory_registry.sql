-- UrbanLeads Model Factory registry.
-- Catalog metadata only: no model download, hosted inference, paid API or runtime is enabled.
create table if not exists public.urbanleads_ai_model_providers (
  id text primary key check (id ~ '^[a-z][a-z0-9_]{2,63}$'),
  display_name text not null check (length(display_name) between 2 and 100),
  provider_type text not null check (provider_type in ('open_source_local', 'hosted_free_tier', 'internal')),
  website_url text,
  lifecycle_status text not null default 'planned'
    check (lifecycle_status in ('planned', 'available', 'disabled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.urbanleads_ai_models (
  id text primary key check (id ~ '^[a-z][a-z0-9_]{2,80}$'),
  provider_id text not null references public.urbanleads_ai_model_providers(id),
  display_name text not null check (length(display_name) between 2 and 140),
  model_identifier text not null check (length(model_identifier) between 3 and 240),
  task_type text not null check (task_type in ('text_generation', 'classification', 'embedding', 'reranking')),
  license_name text not null check (length(license_name) between 2 and 80),
  model_card_url text,
  deployment_mode text not null default 'local_runtime'
    check (deployment_mode in ('local_runtime', 'self_hosted', 'hosted_api')),
  lifecycle_status text not null default 'planned'
    check (lifecycle_status in ('planned', 'available', 'disabled')),
  execution_enabled boolean not null default false,
  requires_owner_runtime boolean not null default true,
  paid_api_required boolean not null default false,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (not execution_enabled or lifecycle_status = 'available')
);

alter table public.urbanleads_ai_model_providers enable row level security;
alter table public.urbanleads_ai_models enable row level security;
revoke all on public.urbanleads_ai_model_providers from anon, authenticated;
revoke all on public.urbanleads_ai_models from anon, authenticated;
grant all on public.urbanleads_ai_model_providers to service_role;
grant all on public.urbanleads_ai_models to service_role;

create index if not exists urbanleads_ai_models_provider_task_idx
  on public.urbanleads_ai_models(provider_id, task_type, lifecycle_status);

insert into public.urbanleads_ai_model_providers (id, display_name, provider_type, website_url, lifecycle_status)
values ('open_source_local', 'Open-source local model catalog', 'open_source_local', 'https://huggingface.co/models', 'planned')
on conflict (id) do update set
  display_name = excluded.display_name,
  provider_type = excluded.provider_type,
  website_url = excluded.website_url,
  lifecycle_status = excluded.lifecycle_status,
  updated_at = now();

insert into public.urbanleads_ai_models
  (id, provider_id, display_name, model_identifier, task_type, license_name, model_card_url, deployment_mode, lifecycle_status, execution_enabled, requires_owner_runtime, paid_api_required, notes)
values
  ('qwen25_05b_instruct', 'open_source_local', 'Qwen2.5 0.5B Instruct', 'Qwen/Qwen2.5-0.5B-Instruct', 'text_generation', 'Apache-2.0', 'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct', 'local_runtime', 'planned', false, true, false, 'Catalog entry only. Requires a compatible local or self-hosted runtime; not currently executable by UrbanLeads.'),
  ('smollm2_360m_instruct', 'open_source_local', 'SmolLM2 360M Instruct', 'HuggingFaceTB/SmolLM2-360M-Instruct', 'text_generation', 'Apache-2.0', 'https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct', 'local_runtime', 'planned', false, true, false, 'Catalog entry only. Requires a compatible local or self-hosted runtime; not currently executable by UrbanLeads.'),
  ('qwen25_15b_instruct', 'open_source_local', 'Qwen2.5 1.5B Instruct', 'Qwen/Qwen2.5-1.5B-Instruct', 'text_generation', 'Apache-2.0', 'https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct', 'local_runtime', 'planned', false, true, false, 'Catalog entry only. Requires a compatible local or self-hosted runtime; not currently executable by UrbanLeads.')
on conflict (id) do update set
  provider_id = excluded.provider_id,
  display_name = excluded.display_name,
  model_identifier = excluded.model_identifier,
  task_type = excluded.task_type,
  license_name = excluded.license_name,
  model_card_url = excluded.model_card_url,
  deployment_mode = excluded.deployment_mode,
  lifecycle_status = excluded.lifecycle_status,
  execution_enabled = excluded.execution_enabled,
  requires_owner_runtime = excluded.requires_owner_runtime,
  paid_api_required = excluded.paid_api_required,
  notes = excluded.notes,
  updated_at = now();
