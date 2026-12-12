# UrbanLeads AI Engine — 100-Item Improvement Batch 10

Focus: harden the standalone prospect promotion eligibility gate. This remains policy-only and is not connected to CRM writes or outreach.

## Implemented and regression-tested
1. Require evidence links to parse as URLs.
2. Require HTTPS for contact, buyer-intent, and consent evidence.
3. Reject localhost evidence destinations.
4. Reject evidence URLs containing embedded username/password credentials.
5. Distinguish invalid/missing evidence URLs with machine-readable rejection reasons.
6. Add an injectable `now` value so timestamp tests are deterministic.
7. Reject future contact-verification timestamps.
8. Reject future consent timestamps.
9. Reject consent timestamps earlier than contact verification.
10. Preserve separate human confirmation of buyer intent.
11. Preserve explicit consent status and evidence requirements.
12. Preserve channel-specific outreach authorization.
13. Keep manual owner review mandatory even when eligibility checks pass.
14. Keep CRM creation disabled.
15. Keep outreach sending disabled.

## Remaining checklist (planned, not implemented)
16–25. Define consent purpose taxonomy and retention periods.
26–35. Define revocation, opt-out, and suppression-list semantics.
36–45. Define evidence ownership and access-control matrix.
46–55. Review URL evidence retention and link rot strategy.
56–65. Add signed/immutable evidence snapshots where legally appropriate.
66–75. Add DB migration only after schema and privacy review.
76–85. Add integration tests against a disposable Supabase environment.
86–95. Add idempotent manual promotion transaction and audit trail.
96–100. Add release preview, rollback checklist, and explicit production approval.

## Release guardrails
- No database migration or Supabase write was performed.
- No production deployment.
- No automatic CRM lead creation or outbound messaging.
- Public research candidates remain distinct from genuine buyer enquiries.
