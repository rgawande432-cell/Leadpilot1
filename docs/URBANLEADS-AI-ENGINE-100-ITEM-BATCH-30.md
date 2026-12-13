# UrbanLeads AI Engine — 100-item Batch 30

## Implemented
1. Corrected retryable HTTP-status word-boundary matching in provider error messages.
2. Corrected non-retryable HTTP-status word-boundary matching.
3. Provider errors containing HTTP 401 are now classified as non-retryable.
4. Provider errors containing HTTP 403 are now classified as non-retryable.
5. Provider errors containing HTTP 404 are now classified as non-retryable.
6. Provider errors containing HTTP 405 are now classified as non-retryable.
7. Provider errors containing HTTP 410 are now classified as non-retryable.
8. Provider errors containing HTTP 422 are now classified as non-retryable.
9. Invalid API-key text is covered as non-retryable.
10. Missing provider configuration text is covered as non-retryable.
11. Unsupported-provider text is covered as non-retryable.
12. Provider errors containing HTTP 408 are retryable.
13. Provider errors containing HTTP 425 are retryable.
14. Provider errors containing HTTP 429 are retryable.
15. Provider errors containing HTTP 500 are retryable.
16. Provider errors containing HTTP 502 are retryable.
17. Provider errors containing HTTP 503 are retryable.
18. Provider errors containing HTTP 504 are retryable.
19. Numeric substrings such as 1500 do not accidentally match HTTP status 500.
20. Timeout text remains retryable even when unrelated digits appear in the message.

## Why this matters
The worker passes provider error strings to the retry policy. Previously, escaped word boundaries in regex literals were interpreted as literal backslash characters, so HTTP status codes embedded in error strings could be misclassified. This could cause transient provider outages to be marked non-retryable, or permanent configuration/authentication failures to be retried unnecessarily.

## Boundaries
- Pure retry-policy logic and tests only.
- No queue schema changes, database writes, provider requests, CRM creation, outreach, paid APIs, merge, or production deployment.
- A retry decision does not guarantee that a provider will recover or return buyer signals.
