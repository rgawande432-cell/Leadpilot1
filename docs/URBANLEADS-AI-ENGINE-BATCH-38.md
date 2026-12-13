# UrbanLeads AI Engine — Batch 38

## Bounded SearXNG transient-failure recovery

This batch improves the existing self-hosted SearXNG adapter. It does not add a provider, turn on paid search, or relax the public-post / buyer-intent gates.

### Implemented safeguards and behavior
1. Keep the configured HTTPS-only SearXNG endpoint.
2. Keep bearer-token authentication.
3. Keep redirects disabled.
4. Keep response caching disabled.
5. Keep JSON content negotiation.
6. Keep the approved engine allowlist.
7. Keep Safe Search level 2.
8. Keep the existing 1 MiB response-body cap.
9. Keep the 70-second per-attempt timeout.
10. Add a maximum of one immediate retry (two HTTP attempts total).
11. Retry HTTP 429 once when the provider's Retry-After delay fits the bounded wait budget.
12. Retry HTTP 500 once.
13. Retry HTTP 502 once.
14. Retry HTTP 503 once.
15. Retry HTTP 504 once.
16. Respect Retry-After expressed as seconds.
17. Respect Retry-After expressed as an HTTP date.
18. Do not retry early when Retry-After exceeds five seconds; leave recovery to the durable job retry queue.
19. Retry transient connection-reset / network / fetch-failed errors once.
20. Do not immediately retry request timeouts.
21. Do not retry permanent 4xx responses.
22. Do not retry malformed JSON.
23. Do not retry payloads missing the results array.
24. Count each actual HTTP request separately.
25. Record the last HTTP status.
26. Record retry count separately from failed response count.
27. Keep success and empty-success counters distinct.
28. Avoid double-counting malformed response failures.
29. Preserve existing result filtering, URL policy and relevance checks.
30. Add a broad regression matrix for transient, permanent, malformed, timeout and backoff behavior.
31. Wire both adapter test files into the quality workflow.

### Safety and scope
- No schema migration.
- No Supabase production data mutation.
- No paid API activation.
- No new scraping or restricted-platform access.
- No change to buyer qualification, location evidence, consent, contact verification, CRM promotion or outreach.
- No production deployment.

### Validation
The latest branch workflow is the source of truth. Tests are not considered passed until the updated commit's CI finishes successfully.
