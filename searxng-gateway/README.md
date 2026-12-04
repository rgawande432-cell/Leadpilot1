# UrbanLeads SearXNG Gateway

This container exposes only an authenticated JSON search endpoint.

- `GET /healthz` is a public, non-sensitive health check.
- `GET /search?q=...&format=json` requires `Authorization: Bearer <SEARXNG_API_KEY>`.
- All other routes are blocked.
- A small in-memory request cap protects the free public endpoint.
- No API provider credentials or customer contact data are stored in this container.

Required runtime secrets (set in Render Dashboard; never commit them):
- `SEARXNG_API_KEY`: at least 32 characters; the same value must later be set as a Supabase Edge Function secret.
- `SEARXNG_SECRET`: a separate random secret used by SearXNG.

The free Render web service sleeps after inactivity and has no persistent disk. This is a test/low-cost option, not an always-on production guarantee. Upstream search engines can still rate-limit or block automated queries. Keep the database source disabled until source terms have been reviewed and live tests pass.
