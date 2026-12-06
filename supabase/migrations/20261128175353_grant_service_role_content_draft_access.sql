-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261128175353
-- Original migration name: grant_service_role_content_draft_access

grant select, insert, update, delete on table public.leadpilot_content_drafts to service_role;
