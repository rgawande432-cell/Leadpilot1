# UrbanLeads Infrastructure & Production Blocker Audit

Updated: 1 December 2026 — verified after discovery-worker v45

## Production architecture (verified)
- Frontend: Vercel project `leadpilot1`; production deployment READY on main. `urbanbuying.com` verified; `www.urbanbuying.com` verified and 301 redirects to apex.
- Database, Auth, Edge Functions and Cron: Supabase project `hbuttmjdlzqwxlqdkgca`.
- Source control: GitHub repository `rgawande432-cell/Leadpilot1`, branch `main`.
- No Cloudflare or Render infrastructure was deleted or migrated during this work.

## Active Supabase Edge Functions (latest checked)
- `leadpilot-discovery-worker`: v45 ACTIVE (automatic-growth-intelligence-v12; Reddit RSS replaced with DDG site-restricted search)
- `public-business-profile`: v2 ACTIVE
- `content-generation`: v8 ACTIVE
- `process-discovery-scan`: v14 ACTIVE
- `public-intent-search`: v13 ACTIVE
- `submit-lead`: v10 ACTIVE (immediate in-app `new_enquiry` notification after successful lead save; notification failures do not fail the enquiry)
- `provider-status`: v3 ACTIVE

## Scheduled jobs (verified active)
- Discovery worker trigger: every 5 minutes
- Enqueue due scans: every 30 minutes
- Retry failed scans: every 10 minutes
- Follow-up reminders: every 15 minutes
- Intake rate-limit cleanup: daily 03:00

## Search-source compliance review (Dec 1)\n- Commercial source audit completed. Google News RSS, Bing News RSS, DuckDuckGo HTML scraping, and Reddit-targeted scraping are suspended pending permission review.\n- GDELT DOC commercial-use permission reviewed with attribution; live API timed out in 20-second verification, so catalog disabled until reachable.\n- Source audit document: `docs/URBANLEADS-SOURCE-TERMS-AUDIT.md`.\n- Owner SMTP setup guide: `docs/SMTP-OWNER-SETUP.md`; credentials must be entered by owner in Supabase Auth UI, never committed.\n\n## Search-source fix and verification
- Removed Brave search implementation from the worker and retired its provider catalog row (disabled, terms-review flag cleared); no Brave calls remain in the worker.
- Reddit public RSS was producing HTTP 429/404. Replaced direct Reddit RSS with DuckDuckGo site-restricted search for Reddit, sharing the existing DDG request budget.
- Four verification scans were run after v45: Google/Bing RSS 6/6 successes, DuckDuckGo public search 2/2 successes, community-targeted DDG 1/1 success; no external-search errors reported in these v12 runs.
- GDELT remains disabled due prior timeouts.
- These runs collected public search candidates, but **0 qualified new signals/leads** were produced. Do not treat candidates/research as confirmed buyers or invent enquiries.

## Code/database updates
- Worker request rate reduced for community search to avoid parallel RSS throttling; then direct Reddit RSS was removed in favor of DDG site search.
- Brave provider catalog entry set disabled and unreviewed/retired.
- New-enquiry owner in-app notification is implemented and deployed (`submit-lead` v10). A notification write failure is returned as a soft status and does not roll back a saved enquiry.\n- Public intake validation smoke test (consent missing) returned HTTP 400 with the expected consent-required message; no lead record was created.\n- Dashboard source-status text updated to match current providers and remove stale Brave configuration messaging.\n- No fake leads or fabricated enquiry records were inserted.
- Automatic scanning remains active with the existing 4-hour config interval. Manual verification scans were queued and completed.

## Remaining owner actions (not safely automatable without owner credentials/approval)
1. Configure custom SMTP in Supabase Auth using the owner’s mail-provider account/credentials for reliable signup, confirmation, and password-reset delivery.
2. Complete legal/terms review for current public search-source usage and any proposed additional provider. No legal conclusion is implied by technical success.
3. Repository visibility is currently **Public** (verified from GitHub API). Set it to Private in GitHub Settings if proprietary source code should be protected; connected GitHub tools do not offer repository visibility changes.
4. Perform a real owner-side end-to-end enquiry test: public profile/form, lead ingestion, owner notification, and contact/follow-up. No fake lead was created for production testing.
5. Optional Render/Cloudflare historical audit: only if owner explicitly wants those old workspaces checked; current frontend runs on Vercel and no migration is needed for current production.

## Latest deployment verification
- Supabase worker v45 ACTIVE.
- Vercel production deployment READY for the latest main commit `b82de2b5dff4693e6b052e3ce20bd9b2a8fea6fb` (pending-audit update), with GitHub Vercel status success. The prior source-status and enquiry-notification commits also deployed READY.
- Vercel custom domains verified: `urbanbuying.com`, `www.urbanbuying.com` redirect to apex; `preview.urbanbuying.com` also verified.
- Latest manual discovery verification batch completed 8/8 jobs successfully with all active search sources healthy; no qualified new signals were found.\n- Intake consent validation was smoke-tested and rejected an unconsented request with HTTP 400; no production test lead was inserted.
