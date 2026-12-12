# UrbanLeads AI Engine — 100-Item Improvement Batch 02

Status key: `[ ] Planned`, `[~] In progress`, `[x] Implemented and regression-tested`.
Batch 02 extends Batch 01. It is an execution checklist, not a claim that all items are shipped.

## A. Buyer intent precision
1. [x] Reject explicit negation such as “not looking for”.
2. [x] Reject already-resolved demand such as “already hired” or “already purchased”.
3. [x] Add regression tests for resolved and negated demand.
4. [x] Add seller-promotion regression coverage.
5. [ ] Separate recommendation intent from quote/transaction intent in stored evidence.
6. [ ] Detect urgency only when explicit wording exists.
7. [ ] Detect future purchase windows without treating them as immediate.
8. [ ] Add phrase-level matched intent evidence.
9. [ ] Add context-window checks around intent phrases to reduce false positives.
10. [ ] Add multilingual negation patterns for Hindi and Marathi.

## B. Publication date integrity
11. [x] Add unit tests for missing, invalid, future, stale, and fresh publication dates.
12. [x] Add separate rejection reasons for missing, invalid, future, and stale dates.
13. [x] Ensure missing publication date is never silently treated as fresh.
14. [ ] Add provider-specific date extraction contract tests.
15. [ ] Preserve provider's original timestamp alongside normalized UTC timestamp.
16. [ ] Reject impossible timestamp values and unsupported formats.
17. [ ] Add tests for daylight-saving and explicit timezone offsets.
18. [ ] Make freshness windows configurable by source policy.
19. [ ] Add freshness distribution per provider and query lane.
20. [ ] Add operator-visible reason counts for date-based rejection.

## C. Location evidence precision
21. [ ] Preserve exact matched locality and city tokens.
22. [ ] Keep query-context location separate from source-text location.
23. [ ] Add service-area coverage matching for multiple locations.
24. [ ] Add pin-code exact-match evidence only when present in source text.
25. [ ] Add state/city ambiguity test fixtures.
26. [ ] Add Hindi and Marathi locality alias fixtures.
27. [ ] Add transliteration-aware location matching with conservative thresholds.
28. [ ] Add location mismatch rejection reason detail.
29. [ ] Add location evidence confidence without overriding exact mismatch.
30. [ ] Add tests for locality names that are common words.

## D. Search query efficiency
31. [ ] Deduplicate equivalent queries after normalization.
32. [ ] Track query count and unique query count per scan.
33. [ ] Rotate category/host combinations deterministically across scans.
34. [ ] Avoid sending a duplicate query to multiple provider adapters in one run.
35. [ ] Add category-specific negative terms with an allowlist for valid buyer vocabulary.
36. [ ] Add query length and encoding validation.
37. [ ] Add source-specific query syntax validation.
38. [ ] Measure results per query before tuning query selection.
39. [ ] Add search coverage summary by host and intent family.
40. [ ] Avoid broadening queries when exact location constraints are explicit.

## E. Evidence and duplicate handling
41. [ ] Add canonical URL fixtures for each supported public-post host.
42. [ ] Normalize tracking parameters without changing post identity.
43. [ ] Add duplicate detection across provider aliases.
44. [ ] Add repost detection without collapsing distinct buyer requests.
45. [ ] Keep title/snippet/source/date provenance immutable after capture.
46. [ ] Add evidence truncation markers rather than silently truncating.
47. [ ] Reject empty or boilerplate-only snippets.
48. [ ] Add source page type checks for individual public posts.
49. [ ] Add safe redirect tests for short links.
50. [ ] Record one primary rejection reason and optional secondary reasons.

## F. Provider reliability
51. [ ] Add per-query timeout and cancellation tests.
52. [ ] Add bounded retry policy for retryable network errors only.
53. [ ] Add provider-specific response schema fixtures.
54. [ ] Add provider rate-limit diagnostics without bypassing limits.
55. [ ] Track empty response separately from parser failure.
56. [ ] Track provider health by last successful result time.
57. [ ] Add duplicate-response detection across consecutive runs.
58. [ ] Add provider latency histograms.
59. [ ] Add circuit-breaker recovery tests.
60. [ ] Keep all provider operations within approved public-source rules.

## G. AI enrichment controls
61. [ ] Validate enrichment output against a strict schema.
62. [ ] Reject model-generated contact fields without source evidence.
63. [ ] Store model/prompt version on enrichment decisions.
64. [ ] Add model timeout and malformed-output tests.
65. [ ] Ensure model output cannot override negative heuristic evidence.
66. [ ] Add language-specific evaluation examples.
67. [ ] Add disagreement tracking between heuristic and model.
68. [ ] Add confidence calibration reports from reviewed examples.
69. [ ] Route borderline cases to human review instead of CRM.
70. [ ] Add explainable evidence summaries with source links.

## H. CRM and contact safety
71. [ ] Keep public candidates out of CRM until explicit promotion requirements pass.
72. [ ] Keep verified phone and email evidence independently traceable.
73. [ ] Reject fabricated or inferred contact values.
74. [ ] Require owner-visible contact verification status.
75. [ ] Require consent/contactability state for outreach.
76. [ ] Keep demo/test records excluded from genuine lead counts.
77. [ ] Add prospect promotion idempotency tests.
78. [ ] Add owner approval audit history.
79. [ ] Prevent research records from creating follow-up reminders.
80. [ ] Prevent unverified prospects from triggering lead notifications.

## I. Funnel analytics and diagnostics
81. [ ] Separate raw result, candidate, signal, prospect, verified contact, and CRM lead metrics.
82. [ ] Add date rejection metrics by provider.
83. [ ] Add buyer-role rejection metrics by category.
84. [ ] Add location rejection metrics by configured service area.
85. [ ] Add query coverage and result-yield comparison.
86. [ ] Distinguish provider failure from a healthy zero-match scan.
87. [ ] Add scan-to-scan deduped funnel metrics.
88. [ ] Exclude demo rows from owner revenue and genuine-lead metrics.
89. [ ] Show exact rejection reasons and evidence in Raw Searches.
90. [ ] Show honest empty states rather than illustrative counts.

## J. Security and release checks
91. [ ] Verify RLS on search results and candidate tables.
92. [ ] Verify owner/business scoping on every prospect query.
93. [ ] Add tests against cross-business data leakage.
94. [ ] Validate all source URLs before rendering links.
95. [ ] Add safe output escaping for untrusted source text.
96. [ ] Add retention/deletion coverage for source evidence.
97. [ ] Add structured, secret-free worker error events.
98. [ ] Add end-to-end discovery-to-review smoke tests.
99. [ ] Require all CI checks and preview inspection before merge.
100. [ ] Require separate explicit approval for production deployment.

## Batch 02 implementation in progress on PR #101
- Negative and resolved buyer-intent detection.
- Seller-promotion regression tests.
- Distinct publication-date rejection reasons.
- Source-date diagnostics regression tests.
- Qualification-diagnostics regression tests.

## Non-negotiable data integrity
- Raw search results are not leads.
- Potential prospects are not verified contacts.
- Demo rows are never counted as genuine leads.
- No guessed personal contact information.
- No automatic outreach.
