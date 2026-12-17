# UrbanLeads job completion persistence regression — 17 Dec 2026

## Production evidence

Latest read-only production audit (17 Dec 2026) reports 222 failed jobs total: 205 watchdog-terminalized failures, 17 other failures, and 3 running jobs. A SELECT-only execution of the migration's exact one-to-one predicates (same business/config, completed run start within -5 seconds/+2 minutes, exactly one completed run per job and exactly one watchdog-failed job per run) found 205 eligible watchdog jobs, 0 unmatched/shared, and 0 multiple matches. All 3 running jobs are older than both 10 and 15 minutes and are stale-recovery candidates. The 17 other failed jobs remain outside the watchdog reconciliation predicate. No job rows were changed.

PostgreSQL recorded SQLSTATE `23502` for the worker's `ai_discovery_jobs` completion update: `scheduled_at` was set to NULL despite the column's NOT NULL constraint. A fresh 24-hour production log query found 175 occurrences of this violation. Inspection of the currently deployed `leadpilot-discovery-worker` version 122 confirms its completion and terminal retry patches still set `scheduled_at` to NULL, so the PR's timestamp fix is not live.

The production worker ignored the Supabase job-update error. The run row had already been marked completed, while the job remained running until the watchdog terminalized it. The function request still returned HTTP 200, so HTTP status alone did not prove that the job was persisted as completed.

## Guard already present in the pending worker branch

- Successful completion writes `scheduled_at: now`, not NULL.
- Retry and terminal retry patches keep a valid scheduled timestamp.
- The worker checks `jobUpdate.error` and routes persistence failures through the retry path.
- The worker checks run-completion persistence errors before proceeding.
- Persistence diagnostics use allowlisted stage/code/status fields and do not expose raw database error text.

## Regression coverage added

`backend/tests/discovery-job-completion-persistence-regression.test.js` covers the production failure signature, success/retry/terminal timestamp invariants, checked persistence writes, invalid retry timestamps, and 100-case timestamp matrices for both terminal and retry patches.

## Stale recovery ordering correction

The previous recovery migration defaulted to 20 minutes while the production self-heal watchdog terminalizes running jobs after 15 minutes. That ordering left a race in which the watchdog could fail a job before the recovery RPC ran. The pending branch now calls recovery at 10 minutes with a 200-job recovery batch and clamps the migration parameter to 5–14 minutes, ensuring recovery gets an opportunity before the 15-minute watchdog cutoff. Regression coverage checks the threshold ordering and a 100-input clamp matrix.

## Historical failure reconciliation prepared

The reconciliation RPC is restricted to watchdog-failed jobs with exactly one completed run matching business ID, config ID, and a narrow start-time window. It additionally requires that the matched completed run is not also inside another watchdog-failed job's matching window, preventing one run from being attributed to multiple jobs. It uses row locks with `SKIP LOCKED`, is batch-bounded, preserves the existing non-null `scheduled_at`, and records the matched run ID in low-PII metadata. It cannot create CRM leads or send outreach. The latest read-only audit identified 205 one-to-one watchdog matches; 17 other failed jobs are outside the watchdog reconciliation predicate and remain excluded. These are current candidates only; the RPC has not been executed. Regression coverage includes 100 overlapping-window fixtures that reject a completed run shared by multiple failed jobs. The function is not invoked by the migration and has not been run in production.

## Verification and operational boundary

Latest tested PR #122 code head `dff1584981b031891e79d362084a159d8df99fca` passed GitHub Actions runs #50009641609 and #50009650829; later audit/documentation commits do not alter the worker or migration code. The earlier Vercel preview for the worker/migration code was READY; no fresh preview was independently verified after later documentation/test changes. The migration has not been applied; its reconciliation RPC has not been executed. No production database writes, worker deployment, merge, or outreach occurred. Production remains on the older worker until the pending changes are explicitly approved and deployed.
