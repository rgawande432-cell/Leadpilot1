# UrbanLeads AI Engine — Batch 34

## Safe multi-business discovery batch selection

Implemented safeguards:
1. Validate claim RPC output is an array.
2. Reject primitive, null, and array-shaped records.
3. Require trimmed job IDs and business IDs.
4. Deduplicate job IDs.
5. Limit each business to one job per worker batch.
6. Validate claimed status when present.
7. Reject completed and failed jobs.
8. Accept queued, pending, processing, and running records returned by the claim RPC.
9. Validate attempt counters.
10. Reject negative and fractional attempts.
11. Accept zero and numeric-string attempt counts.
12. Apply safe default batch size.
13. Clamp caller-supplied limits.
14. Enforce a hard maximum of five jobs.
15. Preserve original job objects.
16. Preserve business scope.
17. Return explicit rejection diagnostics.
18. Report selected and rejected counts.
19. Keep CRM creation disabled.
20. Keep outreach disabled.
21. Integrate bounded multi-business selection into the existing worker.

Safety boundary: the existing database RPC remains responsible for atomic claiming and locking. This policy only validates and bounds records already returned by that RPC. It does not requeue jobs, change database schema, or schedule worker invocations.

Automated Node tests are added in discovery-job-batch-policy.test.js. CI must pass before this batch is considered verified.
