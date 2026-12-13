# UrbanLeads AI Engine — 100-Item Improvement Batch 01

Status key: `[ ] Planned`, `[~] In progress`, `[x] Implemented and tested`.
This is an engineering execution backlog, not a claim that every item is already shipped.
Scope: improve genuine buyer discovery for Indian local businesses while keeping raw research, potential prospects, verified contacts, and CRM leads separate.

## A. Search coverage and query quality
1. [x] Balance approved public-post search lanes across LinkedIn Posts, X, Quora, and Bluesky.
2. [x] Expand construction buyer phrases in Hindi and Marathi.
3. [x] Add direct home-construction demand phrases in English, Hindi, and Marathi.
4. [x] Add negative query terms for testimonials, completed projects, portfolios, project updates, inaugurations, suppliers, and subcontractors.
5. [ ] Rotate category-specific query variants without repeating the same host/intent pair too often.
6. [ ] Add query deduplication metrics before provider calls.
7. [ ] Track provider query coverage by category, area, language, and host.
8. [ ] Add locality aliases and spelling variants for Indian cities and neighbourhoods.
9. [ ] Add transliteration variants for Hindi/Marathi buyer phrases.
10. [ ] Add category-specific buyer phrase packs for retail, home services, manufacturing, healthcare, education, and professional services.

## B. Buyer intent classification
11. [x] Add Hindi and Marathi construction intent regression tests.
12. [ ] Add negative tests for seller promotions that contain buyer-like keywords.
13. [ ] Distinguish first-person buyer requests from third-person news and reposts.
14. [ ] Detect quote, estimate, quotation, budget, and availability requests by category.
15. [ ] Detect recommendation requests separately from explicit purchase requests.
16. [ ] Add language-aware intent phrase dictionaries with versioning.
17. [ ] Add negation handling (e.g. “not looking for”, “no longer need”).
18. [ ] Add temporal intent handling (already purchased, need next month, urgent).
19. [ ] Add buyer-vs-supplier role regression coverage for B2B categories.
20. [ ] Record matched phrase evidence for every classifier decision.

## C. Source freshness and date handling
21. [ ] Keep missing publication dates distinct from stale and invalid dates.
22. [ ] Add source-specific date parsing for supported public post providers.
23. [ ] Extract dates only from explicit provider metadata or page metadata.
24. [ ] Never treat crawl time as publication time.
25. [ ] Add explicit future-date rejection diagnostics.
26. [ ] Add configurable freshness windows by intent type.
27. [ ] Add tests for timezone offsets and date-only values.
28. [ ] Track date availability rate per provider.
29. [ ] Track stale-result rate by query lane.
30. [ ] Surface date-related rejection counts in Raw Searches diagnostics.

## D. Location and service-area matching
31. [ ] Normalize Indian city, district, state, and locality aliases.
32. [ ] Distinguish exact locality evidence from query-only location context.
33. [ ] Support multi-location business service areas.
34. [ ] Add pin-code evidence matching where source text explicitly contains it.
35. [ ] Avoid false matches on locality names embedded inside unrelated words.
36. [ ] Add Marathi and Hindi locality spelling aliases.
37. [ ] Add tests for ambiguous locality names across states.
38. [ ] Track location rejection reasons separately.
39. [ ] Allow owner-approved national service coverage without inventing local evidence.
40. [ ] Show the exact location evidence used for each candidate.

## E. Source reliability and provider operations
41. [ ] Track per-provider success, failure, timeout, and empty-result rates.
42. [ ] Add provider latency percentiles to diagnostics.
43. [ ] Add bounded retries with jitter for transient provider failures.
44. [ ] Keep provider cooldowns visible and explainable.
45. [ ] Detect providers returning repeated identical result sets.
46. [ ] Add safe response-shape validation for each provider adapter.
47. [ ] Track query-level result yield by provider.
48. [ ] Separate “provider healthy but zero matches” from “provider unavailable”.
49. [ ] Add provider circuit-breaker regression tests.
50. [ ] Keep free/public-source constraints explicit; do not silently enable paid sources.

## F. Duplicate, spam, and evidence quality
51. [ ] Normalize canonical URLs across supported post providers.
52. [ ] Add cross-run duplicate detection tests.
53. [ ] Detect near-duplicate reposts using normalized text fingerprints.
54. [ ] Detect short-link redirects safely before URL policy checks.
55. [ ] Reject profile pages that are not individual public posts.
56. [ ] Reject generic category pages, directories, and search result pages.
57. [ ] Add evidence-length and minimum-context checks.
58. [ ] Preserve original title, snippet, URL, provider, and publication date as evidence.
59. [ ] Record a structured rejection reason for each rejected candidate.
60. [ ] Add tests ensuring seller advertisements never become buyer signals.

## G. AI enrichment and explainability
61. [ ] Keep LLM enrichment conservative: it may lower, never raise, heuristic qualification.
62. [ ] Add strict JSON schema validation for model responses.
63. [ ] Record model name and prompt version for reproducibility.
64. [ ] Add timeout, malformed-response, and unavailable-model tests.
65. [ ] Show concise evidence-based reason for AI relevance decisions.
66. [ ] Prevent AI from inventing buyer names, phone numbers, emails, or consent.
67. [ ] Add language-specific model evaluation fixtures.
68. [ ] Compare heuristic-only vs AI-assisted decisions offline.
69. [ ] Track disagreement rate between heuristic and AI classifications.
70. [ ] Add a human-review queue for borderline public-post prospects.

## H. Contact verification and CRM safety
71. [ ] Keep public-post prospects separate from CRM leads until verification requirements pass.
72. [ ] Require an explicit evidence source for every verified contact field.
73. [ ] Never infer phone numbers or email addresses from names or profiles.
74. [ ] Add contact verification method and timestamp audit coverage.
75. [ ] Add consent/contactability state before outreach workflows.
76. [ ] Keep demo records permanently marked as demo and excluded from genuine lead metrics.
77. [ ] Add idempotency tests for prospect-to-lead promotion.
78. [ ] Add duplicate contact checks within the same business account.
79. [ ] Add owner review and rejection actions with audit history.
80. [ ] Ensure raw research cannot trigger CRM notifications or follow-up automations.

## I. Analytics and operator visibility
81. [ ] Show raw results, public-post candidates, potential buyer signals, verified contacts, and CRM leads as separate counts.
82. [ ] Show funnel conversion by source, category, and location.
83. [ ] Show rejection reasons with counts and representative evidence.
84. [ ] Show date freshness coverage and missing-date rate.
85. [ ] Show per-provider query coverage and last successful run.
86. [ ] Distinguish zero results from scan failures in the dashboard.
87. [ ] Add scan history comparison without inflating unique lead counts.
88. [ ] Exclude demo/test records from production analytics by default.
89. [ ] Add CSV export labels that preserve prospect/verified/lead distinctions.
90. [ ] Add clear “no verified leads yet” states instead of placeholder counts.

## J. Reliability, security, and release quality
91. [ ] Add worker idempotency tests for repeated scheduled invocations.
92. [ ] Add per-business concurrency protection for overlapping scans.
93. [ ] Add bounded provider response sizes and payload validation.
94. [ ] Add safe URL and redirect handling regression tests.
95. [ ] Verify row-level security for raw search, signals, prospects, and leads.
96. [ ] Add retention policy tests for raw search evidence.
97. [ ] Add structured error codes without exposing secrets.
98. [ ] Add health checks for the full discovery-to-review pipeline.
99. [ ] Require all regression and type-check workflows before merge.
100. [ ] Require preview verification and explicit approval before production deployment.

## Batch 01 implementation already present in PR #101
- Balanced approved public-post host coverage.
- Hindi/Marathi construction buyer vocabulary.
- Direct construction demand phrases.
- Negative query terms for common promotional/noise content.
- Regression tests for host coverage and multilingual construction queries.

## Release guardrails
- No fake records are counted as genuine leads.
- Raw search results are not CRM leads.
- Public-post candidates are not verified contacts.
- No automatic outreach or contact inference.
- No production deployment from this backlog without a separately verified release.
