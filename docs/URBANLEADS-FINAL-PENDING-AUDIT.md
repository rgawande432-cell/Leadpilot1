# UrbanLeads Infrastructure & Production Blocker Audit

Updated: 30 November 2026 (final batch)

## Current production architecture
- Frontend: Vercel project `leadpilot1`; production domain aliases `urbanbuying.com` and `www.urbanbuying.com`.
- Database, Auth, Edge Functions and Cron: Supabase project `hbuttmjdlzqwxlqdkgca` (ACTIVE_HEALTHY, PostgreSQL 17).
- Source control: GitHub repository `rgawande432-cell/Leadpilot1`, default branch `main`.
- Cloudflare Worker builds were historically failing; no Cloudflare service or domain was deleted during this work.

## Active Supabase Edge Functions (latest verified)
- `leadpilot-discovery-worker`: version 28 (updated with generic-term filtering/query builder)
- `public-business-profile`: v2
- `content-generation`: v8
- `process-discovery-scan`: v14
- `public-intent-search`: v13
- `submit-lead`: v9
- `provider-status`: v3

## Scheduled jobs
The existing cron jobs remain active. No schedule cadence changes were made. This preserves the current hourly/4-hour config intent rather than increasing scan frequency without provider credentials and source quality evidence.

## Safe database updates applied
- Registered discovery provider catalog entries for Google News RSS, SearXNG and Tavily with disabled/default-unreviewed state; existing catalog rows are preserved with `ON CONFLICT DO NOTHING`.
- Added optional `leads.customer_location` column with a 160-character check.
- Both updates were queried after application and verified. Migration SQL is now tracked in `supabase/migrations/20261130124140_leadpilot_provider_catalog_safe_seed.sql` and `supabase/migrations/20261130124145_leadpilot_customer_location_optional.sql`.
- No lead records were fabricated or inserted.

## Code fixes integrated
- Worker recovery and intent qualification batch PR #8 was merged; CI workflow checks for its commit passed.
- Simplified owner onboarding: core business name/category/niche/location/services required, website/contact extras optional; new profile auto-configures discovery and attempts first scan; existing configurations are not overwritten.
- Query builder filters generic business terms and uses more specific category fallback; regression tests added.
- Logo and orange palette changes are in production main already.
- Added a repository CI workflow to run backend tests/health, inline JavaScript syntax checks, and Supabase Edge Function type-checks on main and PRs.

## Discovery source health (still an external dependency)
- News RSS has returned successful fetches, but results are research/news and may not be direct buying intent.
- Brave public search catalog row is currently enabled and terms-reviewed in DB, but previously reported not-connected due to API key/runtime secret status; the secret is not visible through this connector and is not added to code.
- GDELT remains disabled after prior 429/timeouts/format issues.
- No confirmed leads are present. Signals/candidates are not confirmed enquiries.

## Remaining owner actions / limitations
1. Configure custom SMTP in Supabase Auth using a mail provider account and its credentials. This is necessary for reliable signup/confirmation/password-reset email delivery; credentials cannot be set by this integration.
2. Configure the Brave Search API key in Supabase Edge Function secrets and verify it from provider health. Do not paste secret values into chat.
3. Complete legal/terms review before enabling any additional public or third-party search source. Google News RSS/SearXNG/Tavily remain disabled in the provider catalog unless approved.
4. Change repository visibility to Private in GitHub Settings if proprietary source code should be protected; this connection has no repository-visibility action.
5. Render account workspace selection is required before inspecting or changing Render resources; no Render deploy was made. The current frontend is deployed through Vercel.
6. End-to-end real enquiry submission, owner notification, and contact workflow still require a live owner test; no fake leads were generated.

## Verification snapshots
- Vercel production deployment: READY, aliases `urbanbuying.com` and `www.urbanbuying.com`, commit includes current main changes.
- Worker deployed to Supabase version 28 and ACTIVE.
- Latest Vercel production deployment is READY on commit `e797f81633d760c6aec1f223f3ccfe5289d57d77`; domain aliases verified.
- Provider catalog and customer-location column verified after migration.
- Existing cron jobs remain active.
- PR #8 backend regression and inline-JS workflows passed; query-builder tests passed in PR #11. The current onboarding branch inline-JS workflow run passed. The new main quality workflow was added and syntax corrected, but a push-run result is not exposed by the connected GitHub run query; do not claim all checks passed.
