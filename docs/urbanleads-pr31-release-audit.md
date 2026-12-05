# UrbanLeads PR #31 release audit

Audit date: 2026-12-05  
Scope: read-only production schema checks and PR branch validation. No production changes were made.

## Code and preview

- PR #31 remains open and draft.
- Latest reviewed head: `435565dd3f21200bb481f13f55628360b6eb9afd`.
- Backend regression suite: passed (workflow run #973).
- Processing-pipeline syntax validation: passed.
- Vercel preview: READY at https://leadpilot1-citqdstwe-rgawande432-2767.vercel.app.
- Manual Scan queues through `enqueue_discovery_scan` and does not invoke the legacy processor.
- Worker verifies `x-leadpilot-worker-token` before retrieving the SearXNG Vault secret.
- No merge, production website deployment, Edge Function deployment, or migration application was performed.

## Production database compatibility

Read-only checks confirmed that all tables, columns, RPCs, and unique indexes referenced by the PR worker exist in the connected Supabase project.

The following worker RPC signatures and service-role execution grants were verified:
- `claim_leadpilot_discovery_jobs(p_limit integer)`
- `get_urbanleads_searxng_api_key()`
- `verify_leadpilot_discovery_worker_token(p_token text)`
- `upsert_leadpilot_growth_opportunity(...)`

The worker's upsert conflict targets also have matching unique indexes:
- `ai_discovery_search_results(business_id, url, job_id)`
- `ai_discovery_signals(business_id, dedupe_key)`
- `leadpilot_public_prospects(business_id, signal_id)`
- `ai_discovery_source_health(business_id, source_key)`

### Growth Engine permission gap found

The production schema has owner-scoped RLS policies on `leadpilot_growth_opportunities` and `leadpilot_growth_experiments`, but the `authenticated` role has no table-level SELECT privilege. The dashboard's two SELECT queries therefore cannot work even though the policies exist.

The worker also lacks SELECT/INSERT privileges on `leadpilot_growth_experiments`, so it cannot reliably check for or save its daily experiment draft.

PR #31 adds migration `20261205140000_urbanleads_growth_experiment_worker_grants.sql` with the least-privilege grants:
- `authenticated`: SELECT only on both growth tables; existing owner RLS policies continue to filter rows.
- `service_role`: SELECT and INSERT on growth experiments only.
- No `anon` grants and no RLS policy changes.

This migration is committed but has **not** been applied to production.

## Migration history reconciliation blocker

The PR branch currently contains 12 migration files. Supabase reports 52 applied migration versions in the live project:
- 46 live migration versions have no matching file in this branch's `supabase/migrations` directory.
- 6 migration files in the branch are not yet present in the live migration history.

This is a material source-of-truth gap. Do not run `supabase db push` or assume this branch can reproduce a clean database until the missing migration files and unapplied local migrations are reconciled against the remote history. The grant migration should be applied only through a controlled, approved migration process after that reconciliation.

## Branch ancestry and merge scope

- Current `main` is the common ancestor of the category base branch and PR #31.
- `urbanleads-category-query-expansion` is 2 commits ahead of `main`; PR #31's head is 52 commits ahead of `main` and 0 behind.
- PR #29 is 3 commits ahead of `main` and contains overlapping dashboard/manual-scan edits.
- PR #31 is mergeable against its current base branch, but its merge scope is substantially larger than the latest few commits. Do not retarget or merge it to `main` without reviewing the full 52-commit integration history.

## Parallel pull-request coordination

- PR #29 is also open against `main` and changes `index.html` plus the manual-scan regression test. PR #31 now carries the same manual-queue behavior and historical-counter clarification. Do not merge both independently without reconciling the overlapping frontend/test changes.
- PR #32 adds a separate Node/Compose gateway under `infra/searxng/`; PR #35 changes the existing Render gateway under `searxng-gateway/`. The live Render service uses the latter path. Treat PR #32 as an alternate infrastructure option, not an automatic dependency of the Render service release.
- PR #35 remains the relevant trusted-client-IP middleware candidate for the current Render gateway. It is separate from the buyer-intent worker and remains undeployed.

## Release blockers and safe sequence

1. Restore/reconcile the missing migration history without replaying already-applied DDL.
2. Confirm the growth grant migration against the reconciled migration plan; apply only after explicit production approval.
3. Deploy the PR worker to a non-production environment first and verify scheduler claim, SearXNG requests, date filtering, and zero false CRM leads.
4. Validate the preview dashboard's Growth Engine and Manual Scan flows with an owner account.
5. Reconcile the separate Render trusted-IP middleware branch before gateway release.
6. Obtain explicit approval before production merge, database migration, Edge Function deployment, or domain deployment.

## Rollback notes

- Before production rollout, retain the currently deployed Edge Function v101 and the current Vercel production deployment as rollback targets.
- The growth-grant migration is additive; if it is ever necessary to reverse it, revoke only the exact grants introduced by that migration after confirming no worker/dashboard dependency remains.
- Do not delete prospect, signal, search-result, or historical run data as part of rollback.
