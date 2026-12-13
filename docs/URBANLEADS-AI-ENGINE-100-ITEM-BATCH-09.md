# UrbanLeads AI Engine — 100-Item Improvement Batch 09

Focus: database-to-policy contract audit for prospect verification, buyer intent, and consent. No live database changes are made.

## Implemented and regression-tested
1. Audited the existing owner verification migration and RPC.
2. Confirmed the persisted contact-verification fields: `contact_verified_at`, `contact_verification_method`, and `contact_verification_note`.
3. Confirmed the RPC requires an authenticated user and checks business ownership.
4. Confirmed the RPC records contact verification only; its own SQL comment disclaims buyer consent and CRM creation.
5. Confirmed the existing migration does not define persisted consent status, timestamp, or evidence URL fields.
6. Confirmed the promotion eligibility policy requires consent status, capture timestamp, and consent evidence separately.
7. Added backend schema-contract tests to keep this gap visible and prevent contact verification from being treated as consent.
8. Added dashboard regression checks for its explicit “not a CRM lead” and “intent/consent unconfirmed” messaging.
9. Confirmed current prospect review UI does not automatically create CRM enquiries.

## Remaining checklist (planned, not implemented)
10–20. Design consent evidence fields based on a reviewed data-retention and purpose model.
21–30. Define consent capture UX for each channel and purpose.
31–40. Define consent withdrawal and suppression handling.
41–50. Review RLS policies for every new consent field and RPC.
51–60. Add migration only after schema, ownership, and privacy review.
61–70. Add integration tests against a disposable Supabase test project.
71–80. Add CRM promotion transaction with idempotency and provenance.
81–90. Add channel-specific outreach authorization checks.
91–100. Add owner preview, rollback plan, and explicit production approval.

## Release guardrails
- This batch adds tests and documentation only.
- No Supabase migration is applied or created.
- No live database, schema, secrets, paid provider, or production deployment changed.
- A contact-verified prospect remains a research candidate, not a genuine buyer lead.
