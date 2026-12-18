# UrbanLeads AI Engine — 100-Item Improvement Batch 06

Status: [x] implemented in branch; [ ] planned. CI must pass before verification. This batch wires location evidence into the worker; it does not assert every location feature is complete.

## A. Location evidence in qualification
1. [x] Import the shared Indian service-area parser into the worker.
2. [x] Parse configured target area separately from source content.
3. [x] Match configured city against source-authored title and description.
4. [x] Use whole-city token matching, not substring matching.
5. [x] Keep query-area coverage separate from source-text evidence.
6. [x] Reject candidates with neither source location evidence nor target-area query coverage.
7. [x] Record a dedicated source_location_not_found rejection reason.
8. [x] Add a worker integration regression test.
9. [x] Preserve matched city evidence in structured JSONB columns on signals and prospects.
10. [x] Support multiple configured service areas in the UI using pipe-separated city/state entries.
11. [ ] Support state-only targeting without city ambiguity.
12. [ ] Add explicit all-India mode semantics.
13. [ ] Distinguish remote/online service enquiries from local-only enquiries.
14. [ ] Detect city aliases and common spelling variants.
15. [ ] Add transliteration-aware city matching.
16. [ ] Add Hindi and Marathi city-name fixtures.
17. [ ] Test hyphenated and multiword city names.
18. [ ] Test city names overlapping common words.
19. [ ] Avoid using provider domain location as buyer location.
20. [ ] Avoid using business address as buyer location evidence.

## B. Pincode and geography
21. [ ] Store PIN evidence only when explicitly present in source.
22. [ ] Validate PIN-to-city mapping against an authoritative dataset.
23. [ ] Distinguish six-digit numbers from PIN codes by context.
24. [ ] Reject invalid leading-zero PINs.
25. [ ] Preserve original location phrase for review.
26. [ ] Add state/city conflict diagnostics.
27. [ ] Handle multiple city mentions conservatively.
28. [ ] Distinguish delivery destination from buyer residence.
29. [ ] Distinguish project site from buyer location.
30. [ ] Add remote service coverage tests.

## C. Buyer evidence and identity
31. [ ] Keep buyer intent evidence separate from location evidence.
32. [ ] Keep source author identity separate from business account identity.
33. [ ] Do not infer buyer name from username.
34. [ ] Do not infer contact details from search snippets.
35. [ ] Require direct source evidence for phone number.
36. [ ] Require direct source evidence for email.
37. [ ] Preserve evidence excerpt boundaries.
38. [ ] Store source URL with every evidence item.
39. [ ] Preserve original publication timestamp.
40. [ ] Mark unknown publication timestamp explicitly.

## D. Candidate quality
41. [ ] Score buyer intent and location independently.
42. [ ] Keep supplier/procurement intent excluded.
43. [ ] Keep resolved requests excluded.
44. [ ] Keep competitor requests excluded.
45. [ ] Keep job-seeking posts excluded.
46. [ ] Keep promotional posts excluded.
47. [ ] Add category mismatch reason.
48. [ ] Add duplicate-source reason.
49. [ ] Add stale-source reason.
50. [ ] Preserve all rejection reasons for diagnostics.

## E. Data integrity and CRM boundaries
51. [ ] Raw search rows remain research-only.
52. [ ] Public posts remain candidates until qualification.
53. [ ] Qualified candidates remain unverified until contact review.
54. [ ] Verified contacts require evidence and owner review.
55. [ ] CRM leads are never created from synthetic contact fields.
56. [ ] Demo/test businesses excluded from genuine lead counts.
57. [ ] Duplicate updates preserve verification state.
58. [ ] Candidate-to-lead conversion is auditable.
59. [ ] Record qualification policy version.
60. [ ] Record source-policy version.

## F. Observability
61. [ ] Report location-rejected candidate count.
62. [ ] Report query-area-supported candidate count.
63. [ ] Report source-text-supported candidate count.
64. [ ] Report missing location evidence count.
65. [ ] Report location evidence coverage by query.
66. [ ] Separate location rejection from buyer-intent rejection.
67. [ ] Expose diagnostic counts without personal data.
68. [ ] Add worker report schema tests.
69. [ ] Add empty-source location diagnostics.
70. [ ] Add multi-area diagnostic tests.

## G. Privacy and source governance
71. [ ] Process only publicly accessible content.
72. [ ] Do not bypass login or access controls.
73. [ ] Respect provider rate limits.
74. [ ] Preserve source attribution.
75. [ ] Avoid collecting unnecessary personal information.
76. [ ] Do not auto-message source authors.
77. [ ] Do not enrich phone/email through unapproved providers.
78. [ ] Keep paid providers disabled unless explicitly approved.
79. [ ] Bound source excerpts stored for review.
80. [ ] Provide deletion/retention controls.

## H. Regression and release
81. [ ] Test Pune exact city evidence.
82. [ ] Test Puneet does not match Pune.
83. [ ] Test query-only city mention is not source evidence.
84. [ ] Test query-area coverage remains a distinct path.
85. [ ] Test no configured service area does not reject all candidates.
86. [ ] Test multiple configured cities.
87. [ ] Run discovery worker unit tests.
88. [ ] Run backend buyer-intent suite.
89. [ ] Run Edge Function type checks.
90. [ ] Run full PR quality checks.

## I. Operational readiness
91. [ ] Confirm source policy configuration in production.
92. [ ] Confirm no secrets in logs.
93. [ ] Confirm provider failures do not become zero-demand claims.
94. [ ] Confirm raw search visibility remains intact.
95. [ ] Confirm location rejection reasons are visible in run reports.
96. [ ] Confirm CRM remains free of unverified candidates.
97. [ ] Confirm no demo metrics enter owner dashboard.
98. [ ] Confirm no paid API activation.
99. [ ] Review PR before merge.
100. [ ] Require explicit user approval before production deployment.

## Implemented in this batch
- Location parsing and exact city evidence are now called inside the worker's qualification loop.
- A candidate is location-rejected only when configured service areas exist and neither the source title/description nor the configured query establishes the target area.
- Added a worker wiring regression test.
- Remaining items are planned, not claimed as complete.
