# UrbanLeads AI Engine — 100-Item Improvement Batch 08

Focus: a conservative eligibility gate before any future public-prospect-to-CRM workflow. This is not a live promotion feature.

## Implemented and regression-tested
1. Added a pure prospect-promotion eligibility policy.
2. Requires a recorded `contact_verified` state.
3. Requires an allowlisted human verification method.
4. Requires a valid contact-verification timestamp.
5. Requires a source URL for contact evidence.
6. Requires a separate source URL for buyer-intent evidence.
7. Requires explicit human confirmation of buyer intent.
8. Requires consent status exactly `granted`.
9. Requires a valid consent timestamp and consent evidence URL.
10. Requires an explicit supported outreach channel.
11. Returns machine-readable rejection reasons for every failed gate.
12. Even when eligible, action remains `manual_owner_review_required`.
13. Policy evaluation never creates a CRM lead or sends outreach.
14. Added six regression tests for positive, missing-intent, missing-consent, missing-evidence, invalid-method, and manual-review cases.

## Planned (not implemented)
15–25. Map the policy to the actual prospect verification RPC and persisted schema after schema review.
26–35. Add owner-facing separate buyer-intent and consent review controls.
36–45. Add consent scope, channel, source, and revocation audit.
46–55. Add idempotent promotion RPC with duplicate-contact safeguards.
56–65. Add CRM field provenance for every verified contact attribute.
66–75. Add RLS and authorization tests for promotion operations.
76–85. Add negative tests for expired, withdrawn, or mismatched consent.
86–95. Add end-to-end tests from prospect review to CRM lead creation.
96–100. Require preview review and explicit production approval.

## Release guardrails
- This policy is standalone and is not wired to production database writes in this batch.
- No CRM lead is created and no outreach is sent.
- No personal contact value is extracted or stored by this policy.
- No database schema, secret, paid provider, or production deployment changed.
- Public prospects remain research candidates until independently verified.
