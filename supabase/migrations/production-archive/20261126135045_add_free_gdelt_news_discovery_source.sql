-- Exact SQL archived from production supabase_migrations.schema_migrations.
-- This is the authoritative archival copy; do not replay against production.
-- Original version: 20261126135045
-- Original migration name: add_free_gdelt_news_discovery_source

insert into public.ai_discovery_sources (source_key,display_name,source_type,enabled,requires_credentials,terms_reviewed,description)
values ('gdelt_free_news_search','GDELT Project free news search','approved_api',false,false,false,'Free public news-search endpoint; no API key. GDELT usage requires attribution/link to the project. News coverage is a weak intent signal, not a confirmed lead. Source remains disabled pending owner approval of attribution and terms.')
on conflict (source_key) do update set display_name=excluded.display_name,source_type=excluded.source_type,requires_credentials=false,description=excluded.description,updated_at=now();
