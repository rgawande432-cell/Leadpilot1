# UrbanLeads Bluesky buyer-search recall improvement — 16 Dec 2026

## Production audit evidence (read-only)
- Last 7 days: 400 completed discovery jobs produced 1,193 provider results, 507 approved public-post URLs, zero explicit/question buyer candidates, zero prospects created.
- Bluesky direct-search query diagnostics showed 0 returned posts across the sampled repeated query lanes, despite successful API requests.
- SearXNG indexed results were dominated by LinkedIn post URLs and other indexed pages; 1,145 of 1,193 results had no publication date and 48 were stale. None were fresh under the strict freshness gate.
- 157 discovery jobs were failed at max attempts and 3 remained running in the production snapshot.
- Existing CRM sample records are explicitly labeled demo preview, not real leads.

## Change
- Add a dedicated high-recall Bluesky query policy with short category-specific phrases and Hindi/Marathi variants.
- Remove the city from Bluesky query text; the worker still independently requires location evidence in the actual post text before qualification. Query location is never treated as proof of location.
- Rotate a maximum of 3 bounded query lanes per job, preserving the existing request budget.
- Keep buyer qualification, freshness, score, deduplication, consent, CRM promotion and outreach gates unchanged.
- Keep existing location-aware SearXNG query behavior unchanged.

## Safety
- No TID/URL-derived timestamps are trusted as publication dates.
- No scraping of LinkedIn, Facebook, Instagram, or private content.
- No paid API activation or credentials changed.
- No production data/schema writes, merge, migration, or deployment.
