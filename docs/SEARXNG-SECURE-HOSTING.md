# UrbanLeads private SearXNG hosting

This is a staged, provider-neutral Docker Compose deployment for a small always-on Linux VM or Docker host. It is not deployed by this commit.

## Why this shape

- SearXNG is reachable only on the private Docker network; it has no published host port.
- The only ingress is a small Node gateway requiring a long random Bearer token.
- The gateway pins the upstream host, forces JSON/general/safe-search parameters, limits query size and request rate, and has an upstream timeout.
- The Supabase worker continues to filter URLs and classify buyer intent. SearXNG results are not verified leads.
- No paid search API key or API credit is used by this adapter. Search engines behind SearXNG may still impose their own rate limits, CAPTCHAs, blocks, or terms.

The official SearXNG documentation recommends Compose for container deployment and documents the `SEARXNG_SECRET`, bind address, port, and JSON output settings. See https://docs.searxng.org/admin/installation-docker.html and https://docs.searxng.org/admin/settings/settings_server.html.

## Host requirements

Use an always-on Linux VM or Docker host with Docker Engine + Compose plugin, outbound HTTPS, and a public hostname routed through a TLS proxy such as Cloudflare Tunnel. This repository does not create a VM, DNS record, tunnel, or account.

Do not use a sleeping free web-service tier for production discovery. Render Free web services sleep after 15 minutes without inbound traffic and can take about one minute to wake; they are intended for testing/preview, not production reliability. See https://render.com/docs/free.

A zero-cost, always-on host is not guaranteed: free VM offers have eligibility, regional capacity, account verification, and usage limits. Do not create a paid resource without approval.

## Start the stack

From the repository root:

```bash
cd infra/searxng
cp .env.example .env
# Replace BOTH values with independently generated random secrets:
openssl rand -hex 32
openssl rand -hex 32
docker compose up -d --build
docker compose ps
docker compose logs --tail=100 gateway searxng
```

Put the first generated value in `SEARXNG_SECRET` and the second in `ACCESS_TOKEN` in `.env`. Keep `.env` private. Never commit it.

The gateway binds to host loopback only (`127.0.0.1:8080`). Configure the TLS tunnel/proxy to forward its hostname to `http://127.0.0.1:8080`. Do not expose SearXNG port 8080 directly. The tunnel must preserve the Authorization header.

Check readiness locally:

```bash
curl -fsS http://127.0.0.1:8080/healthz
```

Test authenticated search:

```bash
curl -fsS 'http://127.0.0.1:8080/search?q=need%20a%20plumber%20in%20Pune' \
  -H 'Authorization: Bearer YOUR_ACCESS_TOKEN'
```

For public deployment, use the HTTPS hostname provided by your TLS tunnel/proxy. Do not send the token over plain public HTTP.

## Supabase activation (manual approval required)

After the endpoint is publicly reachable over HTTPS and the authenticated test succeeds:

- Set Supabase Edge Function secret `SEARXNG_BASE_URL` to the HTTPS gateway origin (no path).
- Set `SEARXNG_ACCESS_TOKEN` to the same random `ACCESS_TOKEN` used by the gateway.
- Review the SearXNG source terms and enable `searxng_self_hosted` only after verifying search-engine and target-site policies.
- Keep the source disabled until a real end-to-end test passes.

The worker's adapter sends `GET /search` with a Bearer token. It will not work until the gateway URL and secret are configured.

## Limits and safety

- SearXNG is a meta-search transport, not a data provider with guaranteed uptime or coverage.
- Search engines can throttle or block requests. Keep per-business query caps conservative.
- Only public customer-authored post URLs that pass UrbanLeads policy can become candidate signals.
- Never infer phone numbers, emails, identities, consent, or purchases from search results.
- A candidate remains unverified until the business owner verifies contact and the customer gives appropriate consent.
- This stack does not integrate Facebook, Instagram, Google Business Profile, or WhatsApp.
- Logs must not include bearer tokens or full Authorization headers.
- Back up the host's configuration securely; the Compose stack itself stores no customer leads.

## Rollback

```bash
docker compose down
```

Then remove the Supabase secrets and keep the SearXNG source disabled. Do not delete UrbanLeads production data.
