# UrbanLeads AI Engine — 100-Item Improvement Batch 17

Status key: [x] Implemented in branch (CI pending), [ ] Planned.
Scope: observable contact evidence, provider result integrity, and safe prospect review.

## A. Public-post contact evidence
1. [x] Detect explicit email presence in candidate source text.
2. [x] Detect explicit Indian mobile-number presence in candidate source text.
3. [x] Return presence flags only; never return the contact value.
4. [x] Mark every detected contact as requiring manual verification.
5. [x] Keep contact evidence detection separate from buyer-intent classification.
6. [x] Count email-presence signals in the worker run report.
7. [x] Count Indian-phone-presence signals in the worker run report.
8. [x] Count posts with any explicit contact presence in the worker run report.
9. [x] Run diagnostics only on public-post candidates, not arbitrary raw search results.
10. [x] Add regression tests for explicit email, phone, vague contact language, and no value extraction.
11. [ ] Distinguish masked contact values from valid values.
12. [ ] Add international phone evidence patterns without inferring identity.
13. [ ] Add false-positive fixtures for order IDs and long numeric strings.
14. [ ] Add obfuscated email detection only when literal source evidence is preserved.
15. [ ] Add evidence-span redaction before any diagnostic persistence.
16. [ ] Add source-language contact pattern fixtures.
17. [ ] Add candidate-level contact evidence audit trail.
18. [ ] Add safe diagnostics schema validation.
19. [ ] Add contact evidence freshness rules.
20. [ ] Add regression coverage for edited/deleted source posts.

## B. Candidate and prospect separation
21. [x] Keep public posts as potential buyer signals, not confirmed enquiries.
22. [x] Keep prospect creation in the pending contact-verification state.
23. [ ] Require human review before verified status can be assigned.
24. [ ] Verify every CRM promotion entry point.
25. [ ] Add explicit owner approval record for promotion.
26. [ ] Prevent a candidate score from satisfying contact verification.
27. [ ] Prevent AI summary text from satisfying source evidence.
28. [ ] Prevent query keywords from satisfying source evidence.
29. [ ] Require source URL and source-authored evidence for buyer intent.
30. [ ] Add tests for attempted candidate-to-CRM bypass.

## C. Consent and outreach safeguards
31. [x] Keep the existing promotion policy non-creating and non-sending.
32. [x] Require separate buyer-intent confirmation in the promotion policy.
33. [x] Require explicit consent metadata in the promotion policy.
34. [x] Require channel-specific consent match in the promotion policy.
35. [x] Block revoked or suppressed contacts in the promotion policy.
36. [ ] Verify policy is invoked by every future outreach path.
37. [ ] Add consent expiry policy.
38. [ ] Add consent withdrawal audit event.
39. [ ] Add owner-visible consent evidence review.
40. [ ] Add tests for every outreach channel.

## D. Source integrity
41. [ ] Preserve original source text separately from AI-generated summaries.
42. [ ] Preserve source publication time separately from crawl time.
43. [ ] Detect source URL redirects before persistence.
44. [ ] Reject unsafe URL schemes.
45. [ ] Reject private and login-gated content.
46. [ ] Track provider provenance for every candidate.
47. [ ] Track query provenance for every candidate.
48. [ ] Keep duplicate URL counts separate from candidate counts.
49. [ ] Keep rejected URL counts separate from buyer rejection counts.
50. [ ] Add source deletion/retraction handling.

## E. Report integrity
51. [x] Expose contact-presence counts separately from verified leads.
52. [x] Label contact evidence as requiring manual verification.
53. [ ] Add explicit zero-contact-evidence explanation.
54. [ ] Validate report fields against a stable schema.
55. [ ] Preserve backward compatibility for existing dashboard readers.
56. [ ] Keep verified_leads_created at zero unless a real verified lead is created.
57. [ ] Keep leads_created distinct from prospects_created.
58. [ ] Exclude tests and demo businesses from production metrics.
59. [ ] Add report tests for all zero-result states.
60. [ ] Add report tests for provider outages.

## F. Privacy
61. [x] Do not return detected phone/email values from the evidence helper.
62. [x] Do not infer contact information from vague text.
63. [ ] Minimize retention of personal data in raw snippets.
64. [ ] Add retention limits for public-post candidates.
65. [ ] Add deletion workflow for source-author requests where applicable.
66. [ ] Verify tenant-scoped access to prospect evidence.
67. [ ] Verify tenant-scoped access to run diagnostics.
68. [ ] Avoid logging raw contact strings.
69. [ ] Add redaction tests for provider errors.
70. [ ] Document privacy review requirements for new providers.

## G. Provider reliability
71. [ ] Separate provider timeout from healthy-empty result in all adapters.
72. [ ] Add bounded response-body size.
73. [ ] Add per-provider latency percentile reporting.
74. [ ] Add authentication failure classification.
75. [ ] Add rate-limit header parsing.
76. [ ] Respect provider Retry-After values.
77. [ ] Prevent concurrent retry storms.
78. [ ] Verify provider cooldown recovery.
79. [ ] Track provider availability by time window.
80. [ ] Keep paid providers disabled unless explicitly configured.

## H. Buyer quality
81. [ ] Add buyer-role evidence examples for all major categories.
82. [ ] Add seller self-promotion negative fixtures.
83. [ ] Add subcontractor and job-seeker negative fixtures.
84. [ ] Add resolved-purchase negative fixtures.
85. [ ] Add multilingual budget and quotation fixtures.
86. [ ] Add multilingual location evidence fixtures.
87. [ ] Add category-specific intent precision tests.
88. [ ] Add source-level false-positive review samples.
89. [ ] Add manual adjudication feedback loop.
90. [ ] Never optimize for candidate volume at the expense of authenticity.

## I. Release safety
91. [ ] Run contact-evidence tests.
92. [ ] Run worker tests.
93. [ ] Run Edge Function type checks.
94. [ ] Run existing buyer-intent regression suite.
95. [ ] Verify no contact values are added to diagnostics.
96. [ ] Verify no automatic CRM promotion.
97. [ ] Verify no automatic outreach.
98. [ ] Verify no paid provider activation.
99. [ ] Confirm all latest CI checks pass.
100. [ ] Require explicit user approval before merge or production deployment.

## Implemented in this branch
- Worker now reports counts for explicit email and Indian-phone presence among public-post candidates.
- Diagnostics return counts only and explicitly label all such evidence as requiring manual verification.
- The existing helper does not extract or return contact values.
- The existing promotion policy remains a safety gate only; it does not create CRM leads or send outreach.

## Validation and release status
- Changes are committed to the existing feature branch and PR #101.
- CI status must be checked after this commit; no test is claimed passed until GitHub reports success.
- No database migration, merge, or production deployment was performed.
