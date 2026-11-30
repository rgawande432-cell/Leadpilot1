# UrbanLeads Infrastructure Consolidation Audit (2026-11-30)

## Goal
Reduce platform complexity and avoid depending on Cloudflare Builds for the UrbanLeads/LeadPilot app. Keep the current production website and existing data safe while validating a Vercel + Supabase + GitHub setup.

## Verified Supabase project
- Project: Leadpilot1
- Ref: hbuttmjdlzqwxlqdkgca
- Status: ACTIVE_HEALTHY
- Database: PostgreSQL 17
- Existing Edge Functions (all listed ACTIVE at audit time):
  - public-business-profile (v2)
  - content-generation (v8)
  - process-discovery-scan (v14)
  - public-intent-search (v13)
  - leadpilot-discovery-worker (v27)
  - submit-lead (v9)
  - provider-status (v3)

## Verified scheduled jobs
All five jobs were active at audit time:
- leadpilot-discovery-edge-worker — every 5 minutes; calls leadpilot-discovery-worker
- leadpilot-enqueue-due-scans — every 30 minutes
- leadpilot-followup-reminders — every 15 minutes
- leadpilot-intake-rate-limit-cleanup — daily at 03:00
- leadpilot-retry-failed-scans — every 10 minutes

## Verified database snapshot (audit time)
- businesses: 3
- leads: 0
- ai_discovery_configs: 3
- ai_discovery_runs: 55 completed + 5 failed (queried status aggregate)
- ai_discovery_signals: 2
- ai_discovery_jobs: 50 completed
Signals/candidates are not confirmed enquiries. Never fabricate leads or claim lead generation success based solely on scan activity.

## Cloudflare usage found in repository
- CLOUDFLARE-PAGES-SETUP.md describes Worker `leadpilot1` at `https://leadpilot1.rgawande432.workers.dev/` as a frontend hosting target and recommends retaining its workers.dev URL until custom-domain smoke tests pass.
- README identifies the same Worker as the frontend deployment.
- In the audited `index.html`, the examined API integration calls Supabase Edge Function endpoints directly; no Cloudflare Worker API endpoint was found in the scan of Cloudflare/Workers endpoint references.
- This suggests Cloudflare may be a redundant frontend hosting/deployment path rather than a required backend service. This remains a hypothesis pending full runtime/asset and domain smoke tests; do not delete or disconnect Cloudflare yet.

## Proposed target architecture
- Vercel: frontend hosting, previews, production deployment and domain routing (current project already exists).
- Supabase: PostgreSQL, Auth, Edge Functions, Cron scheduling, discovery queue, enquiry intake and notifications.
- GitHub: source control, checks, branch/PR review.
- Cloudflare: retire only after all traffic, DNS, domains, and Worker routes are proven unnecessary and Vercel production smoke tests pass.

## Safe migration phases
1. Inventory: review all Worker code, routes, secrets/bindings, triggers, custom domains, and any client references. Confirm whether Workers are static frontend hosting or have runtime logic.
2. Test Vercel: verify preview URL, static assets, Supabase API calls, auth, onboarding, CRM, and public enquiry flow.
3. Backend audit: check Edge Function logs, scheduled job execution history, queue retries, provider credentials, and function-to-table security/RLS.
4. Reconcile: move only functionality not already handled by Supabase/Vercel. Avoid duplicating active cron or worker jobs.
5. Preview validation: execute end-to-end tests with test business/test enquiry; validate consent, deduplication, rate limits, notifications, and cleanup.
6. Production cutover: only after checks pass; preserve rollback path and existing Cloudflare deployment. No production deploy or DNS change during this audit.
7. Retirement: after verified cutover and rollback window, retire Cloudflare hosting/deployment path if confirmed unused.

## Known blockers / follow-up
- Cloudflare private Build Logs are not available through current connected tools, so exact build failure root cause is not yet confirmed.
- Cloudflare Worker source/config/secret bindings and routing are not fully inventoried from the repo; inspect Cloudflare dashboard/export/logs before any deletion.
- Discovery provider credentials and terms-review status need verification; current activity does not equal confirmed customer enquiries.
- End-to-end test of public enquiry submission and owner notification remains outstanding.

## Guardrails
- No project reset.
- No production deployment or DNS/domain change during this audit.
- No deletion/disconnection of Cloudflare, Supabase functions, cron jobs, secrets, or tables until replacement and rollback are verified.
- Never expose secrets in reports, logs, or commits.
