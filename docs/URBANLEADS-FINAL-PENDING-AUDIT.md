# UrbanLeads Infrastructure & Completion Audit

Updated: 1 December 2026 — verified after provider-status/UI correction (worker v53)

## Production architecture
- Frontend: Vercel project `leadpilot1`; production deployment READY on main. `urbanbuying.com` and `www.urbanbuying.com` configured.
- Database, Auth, Edge Functions and Cron: Supabase project `hbuttmjdlzqwxlqdkgca`.
- Source control: GitHub repository `rgawande432-cell/Leadpilot1`, branch `main`.
- No Cloudflare or Render infrastructure was deleted or migrated during this work.

## Active Edge Functions (verified 1 Dec)
- `leadpilot-discovery-worker`: v53 ACTIVE; Tavily basic-search adapter deployed; reports provider `not_connected` when catalog is approved but key missing.
- `provider-status`: v4 ACTIVE; reports Tavily configured/enabled/terms status explicitly (no stale Brave/GDELT status check).
- `public-business-profile`: v2 ACTIVE.
- `content-generation`: v8 ACTIVE.
- `process-discovery-scan`: v14 ACTIVE.
- `public-intent-search`: v14 ACTIVE; approved Tavily only, no RSS fallback.
- `submit-lead`: v10 ACTIVE.
- 

## Scheduled jobs (verified active)
- Discovery worker trigger: every 5 minutes.
- Enqueue due scans: every 30 minutes.
- Retry failed scans: every 10 minutes.
- Follow-up reminders: every 15 minutes.
- Intake rate-limit cleanup: daily 03:00.

## Search-source status
- Tavily API commercial SaaS permission reviewed against official provider documentation; worker adapter installed, catalog row terms-reviewed and enabled.
- Worker requires secure Edge Function secret `TAVILY_API_KEY`; key not yet configured, so no Tavily calls occur and health reports `not_connected`.
- Free Researcher tier: 1,000 credits/month and no card, per provider; usage hard-stops unless pay-as-you-go is enabled. Owner must keep pay-as-you-go off unless explicitly approved.
- Google/Bing RSS, DDG HTML, Reddit/community scraping suspended. GDELT disabled after timeout/429. Brave retired.
- Source terms audit: `docs/URBANLEADS-SOURCE-TERMS-AUDIT.md`.

## Implemented and verified
- CRM/enquiry backend and consent checks.
- Owner in-app notification after enquiry save; notification failure does not fail enquiry save.
- Content generation, organic post draft and growth-experiment draft pipeline.
- Worker and scheduler infrastructure active.
- Public intake consent validation smoke test rejected missing consent (HTTP 400); no production test enquiry was created.
- No fake leads/signals inserted.
- Production deployment READY for latest provider-status and UI copy commit; READY is deployment status, not a runtime lead test.

## Recent verified issue fixes
- Historical discovery failures included `freeSourceStatus is not defined` in worker v50; current v53 source no longer references that variable and deploy completed ACTIVE. A manual diagnostic job was run successfully through the worker; it completed, created no fake leads, and reported Tavily key missing.
- Dashboard previously claimed RSS/Brave sources were active/optional. UI copy now states Tavily is required and reports `not_connected` clearly.
- Provider-status endpoint now checks Tavily only, returns secure-key configured status, and never exposes credentials.
- Scheduled cron jobs were rechecked active; scan schedule (5 min), enqueue due scans (30 min), retry (10 min), and follow-up reminders (15 min).

## Genuine owner actions still required
1. **Tavily key:** create provider account, accept its terms, securely add `TAVILY_API_KEY` in Supabase Edge Function secrets. Do not paste into chat or commit. This connects the implemented discovery source.
2. **SMTP:** custom Auth SMTP setup using owner email provider credentials, verified sender and SPF/DKIM/DMARC. Guide: `docs/SMTP-OWNER-SETUP.md`.
3. **Real enquiry E2E:** owner submits an actual consenting enquiry (or uses a controlled test business/staging database), then verifies CRM ingestion, owner notification, and follow-up. Do not create fake leads in production.
4. **Repo privacy (optional security hardening):** repo currently Public; owner can change GitHub Settings → General → Danger Zone → Change repository visibility → Private. GitHub connector lacks repo-settings write permission.
5. Optional Render/Cloudflare historical audit only if owner requests; current frontend runs on Vercel.

## Latest deployments
- Supabase worker v51 ACTIVE (Tavily adapter).
- Vercel production deployment READY for main at latest verified production commit prior to this documentation-only update.
- Domain links: `urbanbuying.com`, `www.urbanbuying.com`.
- No tests are claimed unless an actual test command/CI result is recorded.
