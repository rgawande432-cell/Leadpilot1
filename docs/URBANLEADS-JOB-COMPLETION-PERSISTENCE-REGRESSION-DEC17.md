# UrbanLeads job completion persistence regression — 17 Dec 2026

## Production evidence

A read-only production log audit correlated all 176 watchdog-terminalized discovery jobs with completed discovery runs. PostgreSQL recorded SQLSTATE `23502` for the worker's `ai_discovery_jobs` completion update: `scheduled_at` was set to NULL despite the column's NOT NULL constraint.

The production worker ignored the Supabase job-update error. The run row had already been marked completed, while the job remained running until the watchdog terminalized it. The function request still returned HTTP 200, so HTTP status alone did not prove that the job was persisted as completed.

## Guard already present in the pending worker branch

- Successful completion writes `scheduled_at: now`, not NULL.
- Retry and terminal retry patches keep a valid scheduled timestamp.
- The worker checks `jobUpdate.error` and routes persistence failures through the retry path.
- The worker checks run-completion persistence errors before proceeding.
- Persistence diagnostics use allowlisted stage/code/status fields and do not expose raw database error text.

## Regression coverage added

`backend/tests/discovery-job-completion-persistence-regression.test.js` covers the production failure signature, success/retry/terminal timestamp invariants, checked persistence writes, invalid retry timestamps, and 100-case timestamp matrices for both terminal and retry patches.

## Stale recovery ordering correction\n\nThe previous recovery migration defaulted to 20 minutes while the production self-heal watchdog terminalizes running jobs after 15 minutes. That ordering left a race in which the watchdog could fail a job before the recovery RPC ran. The pending branch now calls recovery at 10 minutes and clamps the migration parameter to 5–14 minutes, ensuring recovery gets an opportunity before the 15-minute watchdog cutoff. Regression coverage checks the threshold ordering and a 100-input clamp matrix.\n\n## Operational boundary

This change is test/documentation-only on the existing PR branch. No production database writes, migration application, worker deployment, merge, or outreach occurred. Production remains on the older worker until the pending changes are explicitly approved and deployed.
