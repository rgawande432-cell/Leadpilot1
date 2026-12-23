# UrbanLeads SearXNG Gateway

This container exposes only an authenticated JSON search endpoint.

- `GET /healthz` is a public, non-sensitive health check.
- `GET /search?q=...&format=json` requires `Authorization: Bearer <SEARXNG_API_KEY>`.
- All other routes are blocked.
- No API provider credentials or customer contact data are stored in this container.

## Client IP handling

The gateway treats the Render origin as directly reachable. Therefore **all request forwarding headers are untrusted**: `CF-Connecting-IP`, `X-Forwarded-For`, and caller-supplied `X-Real-IP` are ignored. The middleware validates the socket `REMOTE_ADDR` as an IP address and uses only that peer value for SearXNG's `REMOTE_ADDR` and `X-Real-IP`. If the socket peer is missing or invalid, the effective peer identity is blank and rate limiting uses the shared `unknown` bucket. Diagnostics report header-presence booleans only and never return raw IP addresses.

This is deliberately conservative. If Render's reverse proxy is the socket peer, multiple visitors may share one peer identity and therefore one per-peer bucket. Do not infer an end-user IP from forwarded headers unless a platform-authenticated proxy trust mechanism and source validation are independently established.

## Rate limiting

The gateway enforces both a global and a per-socket-peer sliding-window cap (30 requests per 60 seconds) inside each process. A lock makes each check-and-consume atomic for concurrent threads in that process. **This is not a distributed limit:** separate worker processes or service instances have independent memory and each can accept its own cap. A shared atomic store is required before claiming a service-wide or multi-instance cap. The free Render service is currently configured as one instance, but the process-local limitation remains.

Run isolated tests from this directory with:

```sh
python3 -m unittest discover -s tests -v
```

## Runtime secrets

Set these only in the Render Dashboard; never commit them:
- `SEARXNG_API_KEY`: at least 32 characters; the same value must later be set as a Supabase Edge Function secret.
- `SEARXNG_SECRET`: a separate random secret used by SearXNG.

The free Render web service sleeps after inactivity and has no persistent disk. This is a low-cost best-effort search source, not an always-on guarantee. Upstream search engines can still rate-limit or block automated queries. Only public post URLs from currently approved sources are retained; generic pages and restricted platforms are discarded before lead qualification.
