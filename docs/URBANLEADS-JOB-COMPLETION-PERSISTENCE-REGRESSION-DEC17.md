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

## Operational boundary

This change is test/documentation-only on the existing PR branch. No production database writes, migration application, worker deployment, merge, or outreach occurred. Production remains on the older worker until the pending changes are explicitly approved and deployed.
