# UrbanLeads AI Engine — Batch 15 (20+ Contactability Safeguards)

Scope: add a standalone, pure contactability preflight. It does not connect to Supabase, create CRM leads, extract/store contact details, or send outreach.

## Implemented in this batch
1. Require contact-verified status.
2. Require owner verification.
3. Allowlist verification methods.
4. Require a valid verification timestamp.
5. Reject future verification timestamps.
6. Require human-confirmed buyer intent.
7. Require HTTPS buyer-intent evidence.
8. Require explicitly granted consent.
9. Restrict consent purpose to buyer-enquiry follow-up.
10. Validate requested outreach channel.
11. Validate consent channel.
12. Require requested channel to match consent channel.
13. Require HTTPS consent evidence.
14. Require a valid consent timestamp.
15. Reject future consent timestamps.
16. Reject consent captured before contact verification.
17. Reject revoked consent.
18. Reject opt-outs.
19. Reject suppressed contacts.
20. Reject expired consent.
21. Require expiry to be after consent capture when expiry is supplied.
22. Allowlist contact evidence types.
23. Require manually supplied contact details (metadata flag only).
24. Reject inferred contact details.
25. Require HTTPS contact evidence.
26. Require human review approval.
27. Return machine-readable rejection reasons.
28. Keep CRM creation disabled.
29. Keep outreach disabled.
30. Keep contact extraction/storage disabled.

## Validation
- Added 27 deterministic node:test cases: one positive fixture and 26 independent rejection cases.
- CI verification is pending after this commit.

## Guardrails
- Standalone policy only; not wired into worker or dashboard.
- No database/schema changes.
- No fake leads, contact scraping, or paid provider activation.
- No production deployment.
