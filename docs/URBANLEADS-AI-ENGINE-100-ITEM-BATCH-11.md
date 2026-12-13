# UrbanLeads AI Engine — 100-Item Improvement Batch 11

Focus: consent withdrawal, suppression, purpose limitation, and channel-specific authorization in the standalone prospect eligibility policy.

## Implemented and regression-tested
1. Explicitly block consent status `revoked`.
2. Block a recorded consent-revocation timestamp effective at or before evaluation time.
3. Block contacts marked as suppressed.
4. Require a defined consent purpose.
5. Allow only the explicit `buyer_enquiry_follow_up` purpose for this policy.
6. Require consent to name an allowed outreach channel.
7. Require the consent channel to exactly match the proposed outreach channel.
8. Keep contact verification separate from consent.
9. Keep human-confirmed buyer intent as a separate gate.
10. Preserve evidence URL validation and timestamp chronology checks.
11. Preserve manual owner review as the only permitted next action.
12. Keep CRM creation disabled.
13. Keep outbound messaging disabled.
14. Add tests for revoked status, revocation timestamp, suppression, purpose mismatch, and channel mismatch.

## Remaining checklist (planned, not implemented)
15–25. Decide lawful basis and consent wording with qualified privacy review.
26–35. Define revocation intake UX and immutable event history.
36–45. Define suppression-list persistence, precedence, and retention.
46–55. Define per-purpose consent records and granular channel preferences.
56–65. Define evidence retention/deletion and access controls.
66–75. Review applicable Indian privacy/telecom requirements.
76–85. Design idempotent manual promotion with provenance.
86–95. Add RLS and transactional integration tests in a disposable database.
96–100. Preview, rollback, and explicit production approval.

## Release guardrails
- Policy-only changes; no database schema or data writes.
- No production deployment.
- No automatic lead creation or outreach.
- A public-source prospect remains a research candidate until separately verified and reviewed.
