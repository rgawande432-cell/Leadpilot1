# Buyer OTP and notification delivery safety

## OTP status in this branch

The buyer-request endpoint still does **not** accept an OTP verification claim and does not send codes. The isolated `otp.ts` module is a tested cryptographic challenge primitive only; it is not connected to the live form, database, Supabase Auth, SMS or email.

Policy implemented in the isolated helper:
- Six-digit code generated with Web Crypto randomness and rejection sampling.
- Ten-minute expiry.
- Five-attempt maximum.
- SHA-256 challenge-bound digest; the persisted challenge should contain only the digest, expiry, attempt count and channel metadata.
- Constant-time digest comparison.
- The caller must atomically increment attempts and consume a successful challenge in persistent storage.

Before connecting it to a delivery provider, implement an atomic challenge table/RPC with per-contact and per-IP rate limits, resend cooldown, one-time consumption, channel ownership binding, and strict RLS/service-role-only access. The delivery adapter must send the plaintext code and never log it. A request must be rejected unless the verified channel exactly matches the submitted phone/email. OTP verification must precede buyer consent capture and request submission. Consent remains a separate explicit action.

Provider integration is intentionally deferred: no SMTP/SMS provider is configured or proven, no credentials were added, and no production configuration was changed. Supabase Auth OTP or a vetted transactional provider can be evaluated after delivery availability, pricing, abuse controls and data-processing terms are reviewed.

## Supplier opt-out/revocation semantics

- New matches and pending retries must require both current public-listing and buyer-request opt-in.
- If a supplier opts out before a pending retry, the supplier must not receive a match, CRM lead or notification.
- If a supplier opts out after a match has already been created, preserve the historical match and CRM record as an audit trail; do not silently delete business history.
- Do not create any new notification or re-deliver an existing lead after opt-out. Existing in-app notification rows may remain visible as historical records; an external delivery adapter must check current opt-in immediately before sending and cancel queued unsent deliveries.
- Buyer contact disclosure that already occurred cannot be technically recalled. The product should record the opt-out time and stop future access/delivery where possible. A future revocation workflow should distinguish historical CRM ownership from new delivery authorization.

## Notification delivery reality

The current buyer matching SQL inserts `leadpilot_notifications` records and `leadpilot_followups`. The dashboard notification center reads and updates those records. This proves database/in-app notification creation only. The inspected matching function contains no email/SMS/push send, delivery receipt, retry counter, dead-letter queue or external delivery provider. Do not describe these rows as delivered push/email notifications.

A future external delivery layer should use a transactional outbox, idempotency key, attempt counter, next-attempt time, bounded exponential backoff, terminal/dead-letter state, provider message ID, and a pre-send supplier opt-in recheck. Delivery failures must never roll back or delete the buyer's CRM match.

## Lawful Pune pilot onboarding

- Buyer route: `https://urbanbuying.com/buyer-request.html` is the existing public self-service construction request form. It requires explicit sharing consent. It currently accepts contact details but does not verify ownership by OTP.
- Supplier route: use the existing UrbanLeads business-owner registration/profile flow. Supplier must choose stocked construction material(s), service area(s), public listing, and buyer-request opt-in. Do not activate a supplier on behalf of its owner.
- Share the two existing public routes with real Pune buyers/suppliers through the business's own channels. No scraping, unsolicited contact, or fabricated records.
- Pilot success remains one genuine buyer-authored request with explicit consent matched to at least one genuinely opted-in and serviceable construction supplier.
