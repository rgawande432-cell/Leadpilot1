# UrbanLeads scheduler remediation — safe five-minute cadence

Status: implementation plan based on production read-only verification, 2026-12-06.

## Confirmed production facts

The live Supabase project currently has four active rows in `public.ai_discovery_configs`. The table has `scan_interval_hours integer NOT NULL DEFAULT 1`; it does not have `scan_interval_minutes`. All four active rows currently have `scan_interval_hours = 1`.

The live `public.enqueue_due_discovery_scans()` implementation serializes `scan_interval_hours` into job metadata and suppresses a scan while a run exists within `make_interval(hours => c.scan_interval_hours)`. It also suppresses recent queued/running jobs.

The minute-level Edge Function cron is active, but it only polls/claims jobs. It does not determine the per-business scan cadence. A separate five-minute self-heal watchdog is active.

The production frontend commit `5c5ded72ecd51bd687d57e7db6a9793d4b05d076` has inconsistent defaults:
- First-time automatic config writes `scan_interval_hours: 4`.
- Manual activation writes `scan_interval_hours: 1`.
- The status UI renders the interval in hours.

## Required implementation (do not apply blindly)

1. Add `scan_interval_minutes` with a bounded constraint (5–1440). Preserve `scan_interval_hours` temporarily for backward compatibility while all readers/writers are migrated.
2. Backfill existing active configurations to 5 minutes only as an explicit product rollout decision. New configurations should default to 5 minutes. Keep paused configurations paused.
3. Update `enqueue_due_discovery_scans()` to use the minute field, include both interval fields in metadata during the compatibility window, and preserve the existing no-duplicate queued/running-job guards and recent-run suppression.
4. Keep retry/backoff semantics for failed jobs. A failed attempt must not bypass provider cooldown or generate a tight retry loop.
5. Update frontend activation and auto-activation to write the same bounded minute interval. Display "every 5 minutes" only after the database confirms the saved value. Do not claim a five-minute guarantee: provider rate limits, worker capacity, and Render free-tier cold starts can delay execution.
6. Check any other code paths that insert/update `ai_discovery_configs` (onboarding, settings, admin, tests) before changing the schema contract.
7. Do not touch Reddit source catalog state in this scheduler change. Reddit remains disabled pending separate terms review.

## Required regression coverage

- Active config at 5 minutes becomes due after 5 minutes, not before.
- Config at 60 minutes remains due only after 60 minutes.
- Values below 5 or above 1440 are rejected.
- Paused configs never enqueue.
- Existing queued/running job suppresses a duplicate enqueue.
- Recent successful/running scan suppresses enqueue until the configured interval elapses.
- Failed jobs retain bounded retry/backoff and provider cooldown remains effective.
- Legacy rows/config writers behave safely during the compatibility period.
- Repeated cron invocations remain idempotent.

## Release and verification gates

- Reconcile the recovered production migration archive with the live 52-version history before applying any migration; never replay archived SQL.
- Run migrations against a staging clone first and inspect schema, constraints, function definition, and RLS.
- Test with a non-production owner account and verify the actual timestamps of queued jobs and completed runs.
- Verify provider request volume and free-tier limits before production rollout.
- Deploy Edge Function/frontend only after the DB migration and all checks pass.
- After release, query per-business run cadence and error rates for at least 24 hours.

## Safety note

This branch is documentation-only. It makes no production database, data, cron, Edge Function, Render service, or Vercel deployment changes.
