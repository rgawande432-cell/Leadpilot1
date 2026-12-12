# UrbanLeads AI Engine — Batch 36

## Scheduled-run observability and failure diagnosis

This batch adds low-PII operational telemetry to each discovery job. It does not change cron schedules, database schema, provider permissions, CRM promotion, or outreach.

### Implemented
1. Add deterministic per-job observability builder.
2. Validate start timestamps.
3. Validate completion timestamps.
4. Reject negative durations.
5. Record worker duration in milliseconds.
6. Record attempt number.
7. Count all provider query diagnostics.
8. Count attempted provider queries.
9. Count successful provider queries.
10. Count failed provider queries.
11. Count successful empty-result queries separately.
12. Aggregate provider-level status without query text.
13. Calculate provider failure rate.
14. Calculate result yield per attempted query.
15. Distinguish no provider attempt from a healthy empty search.
16. Distinguish total provider failure from successful zero-result search.
17. Distinguish post-policy rejection from no results.
18. Distinguish unqualified buyer posts from qualified prospects.
19. Distinguish prospects awaiting manual contact verification.
20. Record retry-scheduled vs terminal-failure outcomes.
21. Classify rate-limit failures.
22. Classify authentication/access failures.
23. Classify timeout failures.
24. Classify network failures.
25. Classify blocked/empty provider responses.
26. Omit raw provider error text from telemetry.
27. Omit query text and source URLs from telemetry.
28. Omit all contact details from telemetry.
29. Preserve CRM creation disabled.
30. Preserve outreach disabled.
31. Integrate observability into discovery job metadata.
32. Integrate exception-path telemetry.
33. Add deterministic Node regression tests for all above behaviors.

### Live scheduler inspection (read-only)
The existing database already has active cron jobs for one-minute discovery enqueueing, one-minute worker invocation, five-minute self-heal, and ten-minute failed-scan retry. Recent cron records showed successful scheduler invocations. This batch does not create duplicate schedules.

### Important operational finding
The database contained 17 failed jobs with attempts already at their maximum (3/3). Their stored provider errors show Google News RSS returning no feed items and DuckDuckGo requests timing out or being blocked. Those are not genuine buyer leads and are not automatically reclassified as leads. The next operational fix must focus on the currently approved public-post providers and their observed availability.

### Validation status
Tests added in this batch; CI verification pending. No schema migration, production deployment, or production data mutation.
