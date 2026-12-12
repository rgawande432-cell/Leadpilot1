# UrbanLeads AI Engine — 100-Item Improvement Batch 18

Status: code and regression tests added to feature branch; CI pending; production integration not done.
Scope: explicit human owner-review decision gating. Checklist is not a claim that live CRM promotion is wired.

## A. Authorization and scope
1. [x] Owner role allowlist.
2. [x] Admin role allowlist.
3. [x] Lead-manager role allowlist.
4. [x] Reject viewer role.
5. [x] Require reviewer identity.
6. [x] Require business scope.
7. [x] Match review business to prospect business.
8. [x] Reject cross-business review.
9. [x] Require explicit approve/reject.
10. [x] Reject unknown decisions.

## B. Evidence and time
11. [x] Require review timestamp.
12. [x] Reject malformed timestamp.
13. [x] Reject future timestamp.
14. [x] Require HTTPS evidence URL.
15. [x] Reject HTTP evidence.
16. [x] Reject javascript URL.
17. [x] Reject localhost evidence.
18. [x] Reject credential-bearing URL.
19. [x] Require source evidence reviewed.
20. [x] Return structured blocking reasons.

## C. Buyer verification and privacy
21. [x] Require contact verification.
22. [x] Require human-confirmed buyer intent.
23. [x] Require explicit consent.
24. [x] Block revoked consent.
25. [x] Block suppressed prospects.
26. [x] Block self-review.
27. [x] Reject raw contact in payload.
28. [x] Reject raw contact in notes.
29. [x] Keep contact, intent and consent separate.
30. [x] Do not infer reviewer or buyer identity.

## D. Decision semantics and tests
31. [x] Approval remains review-only.
32. [x] Rejection remains review-only.
33. [x] Never create CRM lead.
34. [x] Never send outreach.
35. [x] Require separate future CRM action.
36. [x] Fail closed on missing input.
37. [x] Return all blocking reasons.
38. [x] Complete approval regression.
39. [x] Complete rejection regression.
40. [x] Invalid role/decision regression.

## E. Further test coverage
41. [x] Missing reviewer test.
42. [x] Cross-tenant test.
43. [x] Timestamp boundary tests.
44. [x] Unsafe URL tests.
45. [x] Missing contact verification test.
46. [x] Missing buyer intent test.
47. [x] Missing consent test.
48. [x] Unreviewed source test.
49. [x] Suppression and withdrawal test.
50. [x] Self-review and raw-data test.

## F-J. Planned integration and release work
51. [ ] Wire policy into authenticated owner review API.
52. [ ] Resolve reviewer from auth session.
53. [ ] Resolve role from trusted membership.
54. [ ] Resolve prospect business server-side.
55. [ ] Persist immutable event transactionally.
56. [ ] Add durable idempotency constraint.
57. [ ] Enforce tenant RLS.
58. [ ] Add concurrency-safe transaction.
59. [ ] Wire policy into CRM promotion endpoint.
60. [ ] Recheck contact verification at promotion.
61. [ ] Recheck buyer intent at promotion.
62. [ ] Recheck consent at promotion.
63. [ ] Recheck suppression at promotion.
64. [ ] Prevent approval replay.
65. [ ] Require explicit owner CRM action.
66. [ ] Keep prospects and leads separately counted.
67. [ ] Redact contact strings from errors.
68. [ ] Add review status metrics.
69. [ ] Add blocked reason metrics.
70. [ ] Run Deno policy tests.
71. [ ] Run full backend tests.
72. [ ] Run inline JS validation.
73. [ ] Run Edge Function type checks.
74. [ ] Verify no automatic lead creation.
75. [ ] Verify no automatic outreach.
76. [ ] Verify no paid provider activation.
77. [ ] Verify preview after deployment quota resets.
78. [ ] Require explicit approval before merge/deployment.

## Implemented
- New pure owner-review policy and Deno regression tests.
- Approval/rejection are review-only results; no database write, CRM insert, or outreach.
- No database migration or production deployment.