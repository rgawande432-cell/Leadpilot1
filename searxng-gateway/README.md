# UrbanLeads SearXNG Gateway

This container exposes only an authenticated JSON search endpoint.

- `GET /healthz` is a public, non-sensitive health check.
- `GET /search?q=...&format=json` requires `Authorization: Bearer <SEARXNG_API_KEY>`.
- All other routes are blocked.
- A small in-memory request cap protects the free public endpoint.
- No API provider credentials or customer contact data are stored in this container.

## Client IP handling

The WSGI middleware validates Cloudflare's `CF-Connecting-IP` value and copies the validated address into `X-Real-IP` before SearXNG/Flask hooks run. If the header is absent or invalid, it falls back to the socket peer address. The incoming `X-Forwarded-For` chain is removed so SearXNG cannot prefer a spoofed caller value; `REMOTE_ADDR` and `X-Real-IP` are both overwritten with the validated edge IP (or socket peer fallback). Caller-supplied `X-Real-IP` is never trusted. The authenticated `/diagnostics/headers` endpoint reports only boolean presence/source indicators; it never returns raw IP addresses.

This relies on the public Render origin being routed through Cloudflare and Cloudflare setting `CF-Connecting-IP` for origin requests. Validate this assumption in the deployed environment before treating that header as a trusted identity signal.

Required runtime secrets (set in Render Dashboard; never commit them):
- `SEARXNG_API_KEY`: at least 32 characters; the same value must later be set as a Supabase Edge Function secret.
- `SEARXNG_SECRET`: a separate random secret used by SearXNG.

The free Render web service sleeps after inactivity and has no persistent disk. This is a low-cost best-effort search source, not an always-on guarantee. Upstream search engines can still rate-limit or block automated queries. Only public post URLs from currently approved sources are retained; generic pages and restricted platforms are discarded before lead qualification.
