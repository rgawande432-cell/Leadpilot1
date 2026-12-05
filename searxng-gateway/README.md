# UrbanLeads SearXNG Gateway

This container exposes only an authenticated JSON search endpoint.

- `GET /healthz` is a public, non-sensitive health check.
- `GET /search?q=...&format=json` requires `Authorization: Bearer <SEARXNG_API_KEY>`.
- All other routes are blocked.
- A small in-memory request cap protects the free public endpoint.
- No API provider credentials or customer contact data are stored in this container.


## Client IP handling

The WSGI middleware validates Cloudflare's `CF-Connecting-IP` value and copies the validated address into `X-Real-IP` before SearXNG/Flask hooks run. If the header is absent or invalid, it falls back to the socket peer address. Caller-supplied `X-Forwarded-For` and `X-Real-IP` values are never trusted as the source address. The authenticated `/diagnostics/headers` endpoint reports only boolean presence/source indicators; it never returns raw IP addresses.

This relies on Render's public web-service ingress being routed through Cloudflare and Cloudflare setting `CF-Connecting-IP` for origin requests:
- Render: https://render.com/articles/how-render-handles-ddos-attacks
- Cloudflare: https://developers.cloudflare.com/fundamentals/reference/http-headers/

Required runtime secrets (set in Render Dashboard; never commit them):
- `SEARXNG_API_KEY`: at least 32 characters; the same value must later be set as a Supabase Edge Function secret.
- `SEARXNG_SECRET`: a separate random secret used by SearXNG.

The free Render web service sleeps after inactivity and has no persistent disk. This is a test/low-cost option, not an always-on production guarantee. Upstream search engines can still rate-limit or block automated queries. Keep the database source disabled until source terms have been reviewed and live tests pass.
