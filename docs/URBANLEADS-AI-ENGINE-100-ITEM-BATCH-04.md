# UrbanLeads AI Engine — 100-Item Improvement Batch 04

Status key: [ ] Planned, [x] Implemented and regression-tested. This backlog is not a claim that all items are shipped.
Scope: suppress duplicate public-post candidates, improve source reliability diagnostics, and protect the boundary between buyer signals and verified CRM contacts.

## A. Duplicate identity and candidate handling
1. [x] Canonicalize supported public-post URLs before candidate deduplication.
2. [x] Collapse tracking-parameter variants of the same public post.
3. [x] Keep distinct post IDs and distinct URLs separate.
4. [x] Prefer the duplicate record with richer source evidence.
5. [x] Report duplicate and rejected URL counts for each discovery run.
6. [ ] Add cross-run text similarity review without collapsing distinct buyer requests.
7. [ ] Add repost detection with author and timestamp evidence.
8. [ ] Add provider-alias canonical URL fixtures.
9. [ ] Track duplicate rate by provider and query lane.
10. [ ] Add idempotency tests for repeated worker execution.

## B. Evidence quality
11. [ ] Require minimum source text context for buyer qualification.
12. [ ] Preserve original source title and snippet without AI rewriting.
13. [ ] Keep matched buyer phrase and surrounding text as evidence.
14. [ ] Separate source text from query text in every qualification record.
15. [ ] Reject generic profile pages and category landing pages.
16. [ ] Detect boilerplate-only and empty snippets.
17. [ ] Add explicit source publication timestamp provenance.
18. [ ] Add evidence truncation markers.
19. [ ] Ensure model summaries never replace original evidence.
20. [ ] Add reviewed positive/negative buyer examples per category.

## C. Buyer verification and CRM boundary
21. [x] Keep qualified public-post candidates in pending contact verification state.
22. [x] Keep verified lead count at zero unless contact verification is completed.
23. [ ] Require evidence URL for each verified phone field.
24. [ ] Require evidence URL for each verified email field.
25. [ ] Store verification method and verifier identity.
26. [ ] Store verification timestamp and expiry/recheck policy.
27. [ ] Require owner review before prospect promotion.
28. [ ] Require consent/contactability state before outreach.
29. [ ] Prevent AI-generated contact details from being persisted.
30. [ ] Add audit tests for prospect-to-CRM promotion.

## D. Provider reliability
31. [ ] Track successful, empty, failed, and malformed provider responses separately.
32. [ ] Track provider latency percentiles.
33. [ ] Add bounded retries only for transient failures.
34. [ ] Add jitter to retry delays.
35. [ ] Keep provider cooldown decisions explainable.
36. [ ] Add response-size limits.
37. [ ] Add provider-specific response schema fixtures.
38. [ ] Track last successful search timestamp per provider.
39. [ ] Separate healthy zero-result scans from provider outages.
40. [ ] Add recovery tests after cooldown.

## E. Search efficiency
41. [ ] Measure unique queries before sending requests.
42. [ ] Track query yield by host, category, area, and language.
43. [ ] Rotate under-served query lanes deterministically.
44. [ ] Avoid duplicate query execution within one worker run.
45. [ ] Add query encoding regression tests.
46. [ ] Add category-specific query budget caps.
47. [ ] Track provider request counts and quota use.
48. [ ] Avoid silent paid-provider fallback.
49. [ ] Keep approved-source allowlist explicit.
50. [ ] Add source-policy regression tests for deferred platforms.

## F. Location evidence
51. [ ] Wire exact city evidence policy into qualification only after compatibility tests.
52. [ ] Preserve query-area match separately from source-text locality evidence.
53. [ ] Add state/city ambiguity fixtures.
54. [ ] Add Hindi locality aliases.
55. [ ] Add Marathi locality aliases.
56. [ ] Add PIN-code-to-service-area validation.
57. [ ] Reject locality substring false positives.
58. [ ] Record exact matched location token.
59. [ ] Add location rejection metrics.
60. [ ] Add national-service-area owner approval.

## G. AI enrichment safety
61. [ ] Validate model output against a strict schema.
62. [ ] Keep AI score bounded by heuristic score.
63. [ ] Store model and prompt versions.
64. [ ] Add malformed JSON fixtures.
65. [ ] Add timeout and unavailable-model tests.
66. [ ] Ensure AI cannot override negation or resolved-demand rejection.
67. [ ] Ensure AI cannot invent contact details.
68. [ ] Record model/heuristic disagreement.
69. [ ] Route borderline signals to human review.
70. [ ] Add category-specific evaluation reports.

## H. Raw search and diagnostics
71. [ ] Keep raw results separate from public-post candidates.
72. [ ] Keep candidates separate from verified contacts.
73. [ ] Keep verified contacts separate from CRM leads until promotion.
74. [x] Expose duplicate and rejected URL counts in the run report.
75. [ ] Show rejection reasons by provider.
76. [ ] Show freshness coverage by provider.
77. [ ] Show last successful scan per provider.
78. [ ] Show provider failure vs zero-match state.
79. [ ] Preserve raw search export provenance.
80. [ ] Exclude demo/test records from all genuine-lead metrics.

## I. Privacy and abuse prevention
81. [ ] Do not scrape private or login-gated content.
82. [ ] Do not infer phone numbers or email addresses.
83. [ ] Do not auto-message public-post authors.
84. [ ] Respect provider rate limits and terms.
85. [ ] Keep source URLs validated before rendering.
86. [ ] Escape untrusted source text in UI.
87. [ ] Restrict prospect access to owning business.
88. [ ] Verify RLS for all discovery tables.
89. [ ] Add retention/deletion policy tests.
90. [ ] Avoid storing unnecessary personal data.

## J. Release and operations
91. [ ] Run worker unit tests and Edge Function type checks.
92. [ ] Run existing lead-processing regression suite.
93. [ ] Run inline JavaScript validation.
94. [ ] Verify preview with a real owner account.
95. [ ] Confirm no demo records entered production.
96. [ ] Confirm no paid provider was newly enabled.
97. [ ] Confirm no automatic outreach is enabled.
98. [ ] Confirm dashboard metrics distinguish candidates from leads.
99. [ ] Require explicit approval before merge if release risk remains.
100. [ ] Require explicit production deployment approval.

## Batch 04 implemented in this branch
- A shared candidate deduplication helper uses the existing approved public-post URL canonicalizer.
- Tracking-parameter variants collapse to one candidate; distinct URLs remain distinct.
- Duplicate selection prefers richer source evidence.
- Regression tests cover duplicate URLs, richer evidence selection, distinct posts, and invalid URLs.
- Discovery run report includes duplicate and rejected public-post URL counts.

## Integrity rules
- A public post is a potential buyer signal, not a verified contact.
- No phone/email is inferred or fabricated.
- No automatic outreach.
- No production deployment from this branch.
