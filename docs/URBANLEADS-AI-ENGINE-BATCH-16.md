# UrbanLeads AI Engine — Batch 16: Automatic Retry and Recovery

## Implemented
1. Centralized retry decision for discovery jobs.
2. Exponential backoff.
3. Configurable maximum attempts.
4. Configurable base delay.
5. Configurable maximum delay.
6. Bounded jitter.
7. Stable deterministic jitter by job identity.
8. HTTP 408 classification.
9. HTTP 425 classification.
10. HTTP 429 classification.
11. HTTP 5xx transient classification.
12. Network failure classification.
13. Timeout classification.
14. Socket/reset classification.
15. Provider overload classification.
16. Explicit transient override.
17. Permanent failure detection.
18. Authentication/authorization failures are not retried.
19. Invalid request failures are not retried.
20. Cancelled jobs are not retried.
21. Unknown failures fail closed.
22. Retry-After seconds support.
23. Retry-After HTTP-date support.
24. Retry-After bounded by maximum delay.
25. Invalid clock/attempt/reason validation.
26. Stable job identity and business-scope invariants.
27. CRM creation and outreach remain disabled by this policy.
28. Worker catch path uses the centralized retry decision.
29. Provider-failure path uses the centralized retry decision.
30. Regression tests cover transient, permanent, cap, jitter, and Retry-After cases.

## Validation status
- Node test cases added in `discovery-retry-policy.test.js`.
- GitHub Actions status is checked after the integration commits; tests are not called passed until CI reports success.

## Integration and guardrails
- Worker persists only the calculated `next_retry_at` and error state using existing job fields.
- No database schema migration.
- No new paid provider activation.
- No CRM promotion, contact extraction, or outreach.
- PR #101 remains open; no merge or production deployment.
