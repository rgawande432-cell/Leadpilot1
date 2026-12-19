# LeadPilot1

LeadPilot is a local-business enquiry and organic prospecting workspace. It keeps genuine enquiries separate from unverified public-search candidates.

## Current features

- Business profile and public enquiry page.
- Enquiry intake with required consent, validation, honeypot, hashed-contact rate limiting, and normalized same-business duplicate protection.
- CRM search/filter, status and qualification, contact editing, follow-up, intent notes/evidence, CSV export, call/WhatsApp/email and copy actions.
- Dashboard counts, score bands, 7-day trend, analytics export.
- Notifications for new enquiries, status changes, due follow-ups and public-prospect events; unread filter, mark read/all read, clear read.
- Follow-up planner stored in DB; reminder cron every 15 minutes.
- Content Studio templates, saved/editable drafts; Campaign Planner saved/editable drafts.
- Live AI content API connector for posts, FAQs, campaigns. Real generation requires `OPENAI_API_KEY` and optionally `OPENAI_MODEL`.
- Public web search candidates remain separate from genuine CRM enquiries and are never auto-verified.
- Intent signals: dedupe, scoring, pending/verified/rejected review, source URLs and CSV export.
- Verified public prospects stored separately, no fabricated contact details, owner-only RLS, unique per signal, contact verification/dismissal, filter/search/export.
- Discovery scheduler: enqueue every 30 minutes, process every 5 minutes, retry failed jobs every 10 minutes with limits.
- Live provider-status check and authenticated engine-health report.

## External source/API setup

The currently approved free-first discovery path uses the self-hosted SearXNG gateway on Render and the public Bluesky search API. These are configured through the central `ai_discovery_sources` registry; the scheduled worker does not use Brave as its active provider. Search hits remain unverified research candidates until buyer intent, locality, freshness and other qualification checks pass. They are not CRM leads.

Optional provider/API configuration:

- `OPENAI_API_KEY`: enables API-backed content generation. Without it, Content Studio uses clearly labelled local templates.
- `OPENAI_MODEL`: optional model override for Content Studio (the function's fallback is `gpt-6-luna`). The discovery worker's optional AI enrichment requires both `OPENAI_API_KEY` and `OPENAI_MODEL`; otherwise it continues with deterministic qualification logic.
- Tavily and Brave are not active discovery providers in the current free-first worker configuration. Do not add their keys or enable them without separately reviewing provider terms, permissions and costs.

Set secrets only in Supabase Dashboard → Edge Functions → Secrets. Never paste secrets in chat or commit them.

Facebook/Instagram, Google Business Profile and WhatsApp are not connected. They require authorized platform credentials and applicable terms/consent review. They are not marked live.

## Deployment architecture

- **Domain and DNS:** Cloudflare remains the registrar/DNS control plane for `urbanbuying.com`. Keep the Cloudflare zone and existing email/verification records. Do not change nameservers or delete DNS records as part of application hosting.
- **Website/frontend:** Vercel project `leadpilot1`, linked to this GitHub repository. Production domains attached to the Vercel project are `urbanbuying.com` and `www.urbanbuying.com` (the latter redirects to the apex). Vercel production deployment and domain verification must be checked before each release.
- **Database and authentication:** Supabase project `hbuttmjdlzqwxlqdkgca`. Supabase Edge Functions deploy independently from the Vercel frontend.
- **Discovery search gateway:** Existing SearXNG gateway remains on Render; it is a Docker/Python service and is not a static Vercel asset.
- **Cloudflare Workers:** The repository currently contains no Wrangler configuration or Cloudflare Worker entrypoint. Do not treat a Worker build as the source of truth for the Vercel website, and do not delete or disable existing Cloudflare Worker services until their dashboard bindings/routes and traffic are separately audited. The Worker URL is not the canonical website host.

### Release checks

1. Confirm the Vercel production deployment is `READY` and aliases include `urbanbuying.com` and `www.urbanbuying.com`.
2. Confirm Cloudflare DNS still serves the Vercel-assigned records for the website while preserving MX/TXT and other unrelated records. Use the exact values shown in the Vercel Domains panel; do not copy stale values from this document.
3. Smoke-test HTTPS homepage, login/auth, public enquiry intake, API health, and Supabase connectivity.
4. Check Supabase Edge Function status and the Render search gateway separately.
5. Do not claim the buyer lead engine is operational until a genuine buyer-authored enquiry is verified into CRM.

## Secrets

Keep provider secrets in the relevant Supabase Edge Function Secrets or Vercel Environment Variables. Never commit them or paste them into chat. Do not expose Supabase service-role keys in browser code or static assets.

## Integrity

No fake leads are seeded. Empty counts indicate no real records yet. Public-search signals remain pending until reviewed. A verified signal can be saved as a prospect without inventing a person's name, phone, email or consent.
