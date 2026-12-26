# UrbanLeads buyer OTP and privacy withdrawal release audit
Updated: 26 December 2026
Scope: branch source and disposable CI coverage. No live provider secrets, live buyer records or production settings were accessed.

## Buyer request OTP — source controls
- Explicit boolean consent is required; string or numeric lookalikes are rejected.
- Public intake uses a server-side Supabase service-role client. The service key is not placed in browser code.
- OTP destination is derived from the stored draft; channel and contact are HMAC-bound to that draft.
- Challenge creation is rate-limited to 3 per contact hash in 30 minutes; each challenge permits at most 5 verification attempts and expires after 10 minutes.
- The OTP proof is signed, bound to draft and challenge, expires after 4 minutes, and is consumed atomically before the request is submitted.
- Provider configuration is checked before draft/challenge creation. Delivery requires HTTPS and fails closed; provider response details are not returned to the browser.
- The legacy direct submission RPC is revoked from public/anon/authenticated and remains service-role-only.
- OTP generation now uses cryptographic random bytes with rejection sampling, avoiding the previous modulo bias.

## Privacy withdrawal — source controls
- Withdrawal contact is derived only from the previously verified contact on the buyer request; a new arbitrary contact cannot be supplied.
- Challenge creation is rate-limited to 3 per request/contact hash in 30 minutes; each challenge permits at most 5 attempts.
- Successful OTP verification extends the verified challenge review window to 24 hours. The short browser proof is only needed to bind the verification event.
- Privacy operator endpoint requires a valid Supabase user token and an explicit operator ID allowlist. The database approval RPC is service-role-only.
- The private revocation worker requires service-role authorization plus a separate worker secret, compared without early-exit string comparison.
- Revocation writes audit metadata, removes buyer matches/notifications, and the pending matcher excludes revoked requests.
- Worker failure leaves approval recorded and returns an approval-pending response so an authorized operator can retry.
- Correction in this batch: operator approval no longer incorrectly requires the four-minute browser proof to remain unexpired; the verified challenge remains reviewable during its 24-hour window.

## Runtime and release status
- `buyer-request` and `buyer-privacy-withdrawal` have `verify_jwt=false` intentionally because they are public intake endpoints; they perform server-side validation and use server-only service credentials.
- `buyer-privacy-operator` and `buyer-privacy-revocation-worker` have `verify_jwt=true`, with additional allowlist/worker-secret checks.
- CORS is limited to the production UrbanBuying origins for privacy endpoints; buyer intake additionally allows the configured project preview hostname pattern. CORS is not treated as authentication.
- Live OTP provider delivery has not been tested. No provider credentials were read or changed. Do not claim that SMS/email delivery is live.
- The two buyer OTP/privacy migrations are not present in the currently observed live Supabase migration history. This feature is not proven live.
- No buyer submissions, OTP messages, WhatsApp messages, production DB writes, secrets changes or deployments were performed.

## Required release tests before production
1. Full browser flow: consent -> OTP start -> provider delivery -> verify -> proof-backed submit -> contact verification persisted.
2. Provider timeout, non-2xx, success-but-response-lost, duplicate start, replay, expiry and simultaneous verify/submit.
3. Per-contact rate limit and per-challenge attempt cap under concurrency.
4. Withdrawal: verified contact only -> OTP -> proof binding -> operator allowlist approval -> worker completion.
5. Worker unavailable/retry, duplicate approval, already-applied approval and operator retry after the browser proof expires but before the 24-hour review window expires.
6. Revocation racing with pending matching; after revocation, zero new matches and no retained buyer-facing notifications.
7. Tenant isolation and service-role-only RPC grants on a disposable Supabase-compatible PostgreSQL fixture.
8. Android-sized browser tests for keyboard, paste, input focus, OTP errors, screen-reader labels and narrow viewport layout.

## Release decision
Source-level protections are substantially present, but live provider delivery, production migration application, operator allowlist configuration and end-to-end privacy operations remain unverified. Keep the feature release-gated until the tests above pass in CI and the provider is separately configured and approved.
