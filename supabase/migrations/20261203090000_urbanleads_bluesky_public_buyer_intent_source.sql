-- UrbanLeads AI engine: keyless public buyer-intent search via the official Bluesky AppView API.
-- Only public customer-authored posts are processed as unverified signals; no contact details are inferred.
insert into public.ai_discovery_sources
  (source_key, display_name, source_type, enabled, requires_credentials, terms_reviewed, description)
values
  ('bluesky_public_search', 'Bluesky public customer-post search', 'approved_api', true, false, true,
   'Official unauthenticated public AppView search API. Processes public post text and permalink only to identify potential customer buying/service requests. No scraping of contact details, no automated outreach, and no CRM conversion without owner verification.')
on conflict (source_key) do update
set display_name = excluded.display_name,
    source_type = excluded.source_type,
    enabled = true,
    requires_credentials = false,
    terms_reviewed = true,
    description = excluded.description,
    updated_at = now();
