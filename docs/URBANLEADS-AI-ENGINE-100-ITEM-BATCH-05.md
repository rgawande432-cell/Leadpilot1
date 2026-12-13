# UrbanLeads AI Engine — 100-Item Improvement Batch 05

Status key: [ ] Planned, [x] Implemented in branch; tests are authored but must pass CI before being called verified.
Scope: provider reliability, honest zero-result diagnostics, retry safety, and source observability.

## A. Provider response outcomes
1. [x] Count provider requests.
2. [x] Count successful HTTP/JSON responses.
3. [x] Distinguish a successful empty result from an outage.
4. [x] Count malformed JSON/schema responses separately.
5. [x] Count failed provider responses.
6. [x] Record latest HTTP status.
7. [x] Record last successful response timestamp.
8. [x] Accumulate request latency.
9. [x] Track maximum observed request latency.
10. [x] Count timeout failures.
11. [x] Count transient 429/5xx failures.
12. [ ] Add latency percentile aggregation over multiple runs.
13. [ ] Track provider-level availability windows.
14. [ ] Add explicit authentication-failure bucket.
15. [ ] Add TLS/DNS/network failure buckets.
16. [ ] Preserve provider error codes without secrets.
17. [ ] Bound diagnostic strings before persistence.
18. [ ] Test missing response body.
19. [ ] Test invalid JSON body.
20. [ ] Test non-array results payload.

## B. Retry and cooldown policy
21. [ ] Retry only transient network failures.
22. [ ] Do not retry malformed provider payloads.
23. [ ] Do not retry authentication failures.
24. [ ] Apply bounded exponential backoff.
25. [ ] Add deterministic jitter source for tests.
26. [ ] Respect Retry-After on 429 responses.
27. [ ] Cap total provider time per worker run.
28. [ ] Prevent retry storms across concurrent jobs.
29. [ ] Add cooldown recovery test.
30. [ ] Keep cooldown reason visible in run report.

## C. Search quality diagnostics
31. [ ] Separate zero results from all-results-rejected.
32. [ ] Separate irrelevant results from invalid URLs.
33. [ ] Record query-level yield.
34. [ ] Record category-level yield.
35. [ ] Record area-level yield.
36. [ ] Record language-lane yield.
37. [ ] Track public-post URL acceptance rate.
38. [ ] Track candidate-to-pending-prospect conversion.
39. [ ] Track prospect-to-verified-contact conversion.
40. [ ] Never count candidates as CRM leads.

## D. Provider governance
41. [ ] Keep explicit source allowlist.
42. [ ] Keep paid-provider activation disabled by default.
43. [ ] Require terms review before enabling new sources.
44. [ ] Preserve source attribution on every result.
45. [ ] Validate provider URL scheme and host.
46. [ ] Add response-size ceiling.
47. [ ] Add provider schema fixtures per source.
48. [ ] Detect provider HTML challenge pages.
49. [ ] Detect rate-limit response headers.
50. [ ] Expose provider configuration state.

## E. Operational resilience
51. [ ] Keep each provider isolated from other provider failures.
52. [ ] Ensure one provider outage does not suppress healthy providers.
53. [ ] Record per-provider success and failure counts.
54. [ ] Keep network timeouts bounded.
55. [ ] Ensure abort timers are always cleared.
56. [ ] Add worker concurrency limits.
57. [ ] Add job idempotency coverage.
58. [ ] Add partial-provider-failure integration test.
59. [ ] Add malformed-response integration test.
60. [ ] Add zero-result integration test.

## F. Buyer authenticity
61. [ ] Preserve source-authored title and description.
62. [ ] Preserve original public URL.
63. [ ] Keep AI summary separate from source evidence.
64. [ ] Keep buyer intent reason separate from contact verification.
65. [ ] Require evidence URL for phone fields.
66. [ ] Require evidence URL for email fields.
67. [ ] Prohibit AI-generated contact fields.
68. [ ] Require manual review for verified status.
69. [ ] Require consent/contactability before outreach.
70. [ ] Audit all CRM promotion paths.

## G. Data integrity
71. [ ] Keep Raw Searches separate from candidates.
72. [ ] Keep candidates separate from verified prospects.
73. [ ] Keep verified prospects separate from CRM leads until owner-approved.
74. [ ] Exclude test businesses from genuine-lead metrics.
75. [ ] Exclude demo data from revenue metrics.
76. [ ] Keep source timestamps distinct from crawl timestamps.
77. [ ] Avoid inferring publication dates from crawl time.
78. [ ] Preserve rejection reasons.
79. [ ] Add run-level diagnostic schema validation.
80. [ ] Add backward-compatible report tests.

## H. Privacy and safety
81. [ ] Do not access private/login-gated content.
82. [ ] Do not infer phone numbers or email addresses.
83. [ ] Do not auto-contact public-post authors.
84. [ ] Respect provider terms and rate limits.
85. [ ] Avoid collecting unnecessary personal data.
86. [ ] Restrict prospect data to owning business.
87. [ ] Verify RLS policies for discovery tables.
88. [ ] Add retention and deletion coverage.
89. [ ] Escape untrusted source text at render time.
90. [ ] Keep credentials out of logs and diagnostics.

## I. Regression and release
91. [ ] Run provider adapter unit tests.
92. [ ] Run worker qualification tests.
93. [ ] Run Edge Function type checks.
94. [ ] Run existing buyer-intent regression suite.
95. [ ] Verify healthy-empty reporting.
96. [ ] Verify provider-outage reporting.
97. [ ] Verify no paid source is enabled.
98. [ ] Verify no automatic outreach.
99. [ ] Verify no demo/test lead enters production metrics.
100. [ ] Require explicit approval before production deployment.

## Implemented in Batch 05 branch
- SearXNG adapter now records request count, HTTP status, success/failure counts, empty responses, malformed payloads, last success timestamp, accumulated/max latency, timeouts, and transient HTTP failures.
- Added focused Node test coverage for non-empty success, healthy-empty response, malformed schema, and HTTP 503 failure.
- These tests still require CI confirmation; checklist completion is not a claim that all 100 items are shipped.

## Integrity rules
- A successful empty search is not a provider outage.
- A provider failure is not evidence that there are no buyers.
- A public post is only a potential buyer signal, not a verified contact.
- No phone/email is inferred; no automatic outreach.
- No production deployment from this branch.
