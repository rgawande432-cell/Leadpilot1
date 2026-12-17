# UrbanLeads hosting and domain architecture

## Target architecture

- **Cloudflare:** Keep the `urbanbuying.com` domain registration and DNS zone here. Do not move nameservers or remove the zone.
- **Vercel:** Host the website/frontend from the existing GitHub repository `rgawande432-cell/Leadpilot1` using the existing Vercel project `leadpilot1`.
- **Supabase:** Keep the existing database, authentication, and Edge Functions in project `hbuttmjdlzqwxlqdkgca`.
- **Render:** Keep the existing Docker/Python SearXNG discovery gateway on Render until a separately tested replacement exists.

## Cloudflare DNS safety

1. Keep the Cloudflare zone active and continue managing DNS there.
2. In Vercel → Project `leadpilot1` → Settings → Domains, inspect the current DNS instructions for `urbanbuying.com` and `www.urbanbuying.com`.
3. In Cloudflare DNS, ensure only the website host records match the exact current values Vercel displays. Do not rely on old copied IP/CNAME values.
4. Preserve MX, TXT, DKIM, SPF, DMARC, domain verification, and any unrelated records.
5. Do not change nameservers, delete the Cloudflare zone, or remove Worker services as part of the website move.
6. After any DNS change, verify HTTPS, apex, www redirect, authentication, public enquiry intake, API health, and Supabase connectivity.

## Vercel release checks

- Use the existing Vercel project `leadpilot1`; do not create a replacement project or repository.
- Production must show `READY`, with `urbanbuying.com` and `www.urbanbuying.com` attached and verified.
- Verify the production commit and deployment aliases; a READY preview deployment is not a production release.
- Avoid repeated preview deployments when the Vercel daily deployment limit is reached.

## Cloudflare Workers: migration status

The repository currently has no `wrangler.toml`, `wrangler.json`, or Cloudflare Worker entrypoint. The production application logic visible in the repository is instead split across the Vercel-hosted frontend, Supabase Edge Functions (including `leadpilot-discovery-worker`), and the Render SearXNG gateway.

The existing Cloudflare Worker services may be static-asset deployments or dashboard-configured services. Their routes, bindings, secrets, and traffic cannot be inferred from this repository. Keep them untouched until those settings are inspected and each required route has a tested Vercel/Supabase/Render equivalent. Do not claim that Worker runtime migration is complete based only on a Vercel website deployment.

## Secrets and integrity

- Store backend credentials in Supabase Edge Function Secrets or Vercel Environment Variables as appropriate.
- Never expose Supabase service-role keys in browser code or static assets.
- Do not commit secrets or paste them into chat.
- Do not seed fake leads. Public-search candidates are not CRM enquiries until the required buyer-authored evidence and consent checks are satisfied.
