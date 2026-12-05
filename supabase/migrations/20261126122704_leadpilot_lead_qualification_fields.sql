-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261126122704
-- Original migration name: leadpilot_lead_qualification_fields

alter table public.leads add column if not exists evidence_url text, add column if not exists intent_summary text, add column if not exists qualification_status text not null default 'Unreviewed', add column if not exists followup_at timestamptz, add column if not exists qualification_notes text; create index if not exists leads_business_followup_idx on public.leads(business_id, followup_at);
