# UrbanLeads AI Engine — 100-Item Improvement Batch 03

Status key: `[ ] Planned`, `[~] In progress`, `[x] Implemented and regression-tested`.
This is an execution backlog. A checked item means code and a regression test exist; it does not imply production deployment.

## A. Indian location evidence
1. [x] Parse Indian city/state service-area strings.
2. [x] Remove state/country labels from city matching.
3. [x] Deduplicate repeated city service areas.
4. [x] Match whole city names in source text, not substrings inside unrelated words.
5. [x] Keep query-context location separate from source-text location evidence.
6. [x] Detect explicit six-digit Indian PIN codes conservatively.
7. [ ] Add common Marathi locality aliases with source-grounded tests.
8. [ ] Add Hindi city-name aliases with source-grounded tests.
9. [ ] Add transliteration matching only when confidence is unambiguous.
10. [ ] Add ambiguous city-name fixtures across Indian states.

## B. Multi-area service coverage
11. [ ] Support multiple service cities per business in qualification.
12. [ ] Preserve which configured service area matched.
13. [ ] Distinguish city-level match from PIN-code-level match.
14. [ ] Keep out-of-area evidence as a separate rejection reason.
15. [ ] Add tests for overlapping service-area aliases.
16. [ ] Avoid widening a single-city business to all of India.
17. [ ] Support owner-approved national service coverage as a separate mode.
18. [ ] Require explicit configuration before national coverage is used.
19. [ ] Preserve original owner-entered service-area text for audit.
20. [ ] Show matched service-area evidence to the reviewer.

## C. Buyer identity and intent context
21. [ ] Detect first-person language separately from quoted third-party requests.
22. [ ] Detect “asking for a friend” as recommendation context, not verified buyer identity.
23. [ ] Detect buyer request copied into seller promotion.
24. [ ] Distinguish buyer question from a seller answering a question.
25. [ ] Add quote/estimate intent subtype.
26. [ ] Add availability/stock intent subtype.
27. [ ] Add appointment/booking intent subtype.
28. [ ] Add urgent demand only with explicit urgency evidence.
29. [ ] Add future purchase date without classifying it as immediate demand.
30. [ ] Store matched phrases and context snippets for reviewer explanation.

## D. Search precision and diversity
31. [ ] Add deterministic category/host/intent rotation.
32. [ ] Deduplicate normalized queries before sending.
33. [ ] Add per-scan query budget enforcement.
34. [ ] Track query count and unique query count.
35. [ ] Track result yield by exact query lane.
36. [ ] Add query-language metadata.
37. [ ] Add locality alias coverage by city.
38. [ ] Keep negative terms category-specific.
39. [ ] Avoid excluding legitimate suppliers when the business sells wholesale.
40. [ ] Add query regression fixtures for all major business categories.

## E. Canonical URL and duplicate control
41. [ ] Add canonical URL fixtures for LinkedIn, X, Quora, and Bluesky.
42. [ ] Remove tracking parameters without changing post identity.
43. [ ] Normalize trailing slashes and host casing.
44. [ ] Reject profile pages that are not public posts.
45. [ ] Reject search and category pages.
46. [ ] Detect reposts across supported providers.
47. [ ] Keep distinct posts from the same author separate.
48. [ ] Add stable content fingerprint tests.
49. [ ] Preserve source URL exactly as captured alongside canonical URL.
50. [ ] Keep duplicate rejection reason visible.

## F. Provider quality and reliability
51. [ ] Add provider response contract fixtures.
52. [ ] Track healthy zero-result responses separately from failures.
53. [ ] Track per-provider latency and timeout rate.
54. [ ] Add bounded retries for transient errors only.
55. [ ] Respect provider rate limits and cooldowns.
56. [ ] Detect identical response payloads across runs.
57. [ ] Add provider-specific date extraction tests.
58. [ ] Track publication-date coverage by provider.
59. [ ] Add per-query yield diagnostics.
60. [ ] Avoid silently enabling paid APIs or new scraping sources.

## G. AI enrichment safety
61. [ ] Enforce strict JSON schema for enrichment output.
62. [ ] Store model and prompt version.
63. [ ] Ensure model output cannot reverse negative heuristic evidence.
64. [ ] Prevent AI from inventing names and contact details.
65. [ ] Require source evidence for every extracted contact field.
66. [ ] Add timeout and malformed-response tests.
67. [ ] Add Hindi/Marathi evaluation fixtures.
68. [ ] Track heuristic/model disagreement.
69. [ ] Route borderline results to human review.
70. [ ] Provide a short evidence-backed explanation for each decision.

## H. CRM integrity and verification
71. [ ] Keep raw search results out of CRM.
72. [ ] Keep potential prospects separate from verified contacts.
73. [ ] Require independently evidenced phone and email fields.
74. [ ] Store verification method and timestamp.
75. [ ] Require contactability/consent status before outreach.
76. [ ] Keep demo/test records excluded from genuine lead metrics.
77. [ ] Add prospect-to-lead promotion idempotency tests.
78. [ ] Add same-business duplicate contact tests.
79. [ ] Add owner approval/rejection audit trail.
80. [ ] Prevent unverified prospects from triggering reminders or notifications.

## I. Dashboard and diagnostics
81. [ ] Show raw results and qualified buyer candidates separately.
82. [ ] Show location match/mismatch counts.
83. [ ] Show PIN-code evidence only when found in source text.
84. [ ] Show provider health separately from lead yield.
85. [ ] Show source date coverage and rejection reasons.
86. [ ] Show query coverage by platform and language.
87. [ ] Show duplicate and repost counts.
88. [ ] Exclude demo rows from all genuine-lead and revenue totals.
89. [ ] Show no-data states honestly.
90. [ ] Preserve evidence links and timestamps in exports.

## J. Release, privacy, and operational controls
91. [ ] Verify RLS for discovery results and prospect tables.
92. [ ] Verify business ownership scope for all candidate reads.
93. [ ] Add cross-business isolation tests.
94. [ ] Escape untrusted source content before dashboard rendering.
95. [ ] Validate source URLs before link rendering.
96. [ ] Add retention/deletion tests for stored public evidence.
97. [ ] Add structured secret-free error diagnostics.
98. [ ] Add end-to-end discovery-to-review smoke tests.
99. [ ] Require CI pass and preview verification before merge.
100. [ ] Require explicit approval before production deployment.

## Batch 03 code added to PR #101
- Conservative Indian service-area parsing.
- Exact whole-city source-text matching.
- Query context does not count as source evidence.
- Explicit six-digit PIN code extraction.
- Regression tests for city parsing, substring false positives, query-context separation, and PIN-code format.

## Data integrity rules
- No fabricated contact data.
- No fake leads in production metrics.
- No raw-search-to-CRM promotion without verification.
- No automatic outreach.
- No production deployment without explicit approval.
