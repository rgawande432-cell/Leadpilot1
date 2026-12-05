-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261126124149
-- Original migration name: leadpilot_public_enquiry_consent_fields

alter table public.leads add column if not exists consent_at timestamptz; alter table public.leads add column if not exists consent_text text;
