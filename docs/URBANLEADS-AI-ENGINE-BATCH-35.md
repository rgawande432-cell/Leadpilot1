# UrbanLeads AI Engine — Batch 35

## Actual transient-failure requeue integration

The live database claim function was inspected read-only. It claims only rows with status = queued, scheduled_at <= now(), and next_retry_at either null or due. The worker previously stored retry timestamps while leaving failed jobs in status = failed, so those rows could not be claimed again.

This batch:
1. Adds a pure queue-patch builder.
2. Requeues retryable jobs using the existing queued status.
3. Sets scheduled_at to the computed retryAt.
4. Sets next_retry_at to the same computed retryAt.
5. Clears completed_at for requeued jobs.
6. Leaves terminal failures in failed status.
7. Clears retry timestamps for terminal failures.
8. Fails closed for missing decisions.
9. Fails closed for missing/malformed retry timestamps.
10. Normalizes retry timestamps to ISO.
11. Validates the current timestamp before scheduling.
12. Marks retry queue state as scheduled or terminal in metadata.
13. Keeps CRM creation disabled.
14. Keeps outreach disabled.
15. Preserves the existing atomic claim RPC.
16. Uses existing columns only; no migration or schema change.
17. Adds deterministic regression tests for queue transitions.
18. Integrates the patch into provider-failure handling.
19. Integrates the patch into worker exception handling.
20. Reports retry state through existing job metadata.

This makes retryable failures eligible for a later claim once their scheduled time is due. It does not itself invoke the worker; the existing scheduler/cron still needs to invoke the worker.

Tests are added; CI verification pending.
