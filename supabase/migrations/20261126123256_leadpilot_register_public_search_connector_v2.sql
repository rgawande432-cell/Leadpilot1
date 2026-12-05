-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261126123256
-- Original migration name: leadpilot_register_public_search_connector_v2

insert into public.ai_discovery_sources(source_key,display_name,source_type,enabled,requires_credentials,terms_reviewed,description,updated_at)
values('brave_public_web_search','Brave public web search API','approved_api',false,true,false,'Public search candidates only. Requires API key and terms/compliance review; search results are not verified leads.',now())
on conflict(source_key) do update set display_name=excluded.display_name,source_type=excluded.source_type,enabled=false,requires_credentials=true,terms_reviewed=false,description=excluded.description,updated_at=now();
