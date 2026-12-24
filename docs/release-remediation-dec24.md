# UrbanLeads release remediation — development-only audit

Branch: `urbanleads/release-remediation-dec24`
Base: production `main` at `3b04f81d057c9d970cd71c8e3b2bcafaefe310e2`

This document records verified source-level blockers and safe implementation requirements. It does not apply migrations, change production, send OTPs, or submit buyer requests.

## 1. PR #205 — preserve unmatched buyer requests

Verified source facts:
- `main`'s `supabase/migrations/20261218120000_unicode_buyer_request_matching.sql` deletes a newly inserted request when no opted-in business matches, and returns a duplicate-style response without a request ID.
- PR #205 head `c43a79b2112d4d2f36c05214b8a06e1ae29241a3` changes that branch to update `matched_business_count = 0` and return `success=true`, `duplicate=false`, `request_id`, `matched_business_count=0`, `pending_match=true`.
- PR #205 adds `backend/tests/buyer-request-retention.test.js` and extends the rate-limit concurrency test.
- Live production has the pending-match behavior already, but the exact historical migration provenance is not established. The production migration ledger and live schema must remain untouched.

Required source correction:
1. Preserve the original inserted request row when no supplier matches.
2. Set `matched_business_count=0`.
3. Return the stable `request_id` and `pending_match=true`, without misclassifying it as a duplicate.
4. Keep the existing consent, dedupe, rate-limit, locality, opted-in supplier, and five-match constraints unchanged.
5. Do not add a new migration that replays or rewrites an already-applied production migration. Reconcile the canonical migration history separately before release.

Regression matrix:
- no eligible suppliers => request row persists, request ID returned, pending_match true;
- later supplier opt-in => pending request becomes eligible and creates at most five matches;
- repeated dedupe key => duplicate response, no second request or lead;
- concurrent same-contact submissions => one retained request and bounded attempt count;
- no-consent, invalid contact, locality mismatch, supplier opt-out => no match/share;
- ensure the migration test is run against a clean isolated database built from the complete ordered migration history.

## 2. PR #223 — buyer withdrawal and trusted verification

The PR migration adds revocation audit fields and a private RPC. It revokes EXECUTE from PUBLIC/anon/authenticated and grants only service_role. The function also removes CRM contactability, cancels follow-ups, removes notifications, blocks pending matching, and makes duplicate resubmission fail closed.

Missing product workflow:
1. Publish a privacy/withdrawal route on the buyer-facing site and include it in the consent notice and confirmation message.
2. Buyer submits a withdrawal request using a request reference plus a previously verified channel. Do not reveal whether a request exists before verification.
3. Send a short-lived one-time verification challenge to the already-recorded channel; never accept a new destination as proof of identity.
4. Rate-limit issuance and verification per request and destination; store only keyed hashes; consume the challenge atomically once.
5. Queue a withdrawal case for an authorized privacy/support operator. Record verification evidence metadata, operator identity, decision, timestamps, and reason without storing OTP plaintext.
6. Only a server-side service-role worker invokes `revoke_urbanleads_buyer_request_consent`; no browser/client RPC and no user-controlled actor/source/reason.
7. Return a neutral confirmation and provide an auditable completion status.

Required additional tests:
- anon and authenticated cannot EXECUTE the RPC (including inherited PUBLIC privileges);
- service_role can execute; forged actor/source fields are rejected at the trusted server boundary;
- two concurrent revoke calls serialize and leave one immutable audit event;
- duplicate retry is idempotent and does not re-open contactability;
- concurrent pending matcher and revoke cannot create a post-revocation match;
- follow-up cancellation and notification cleanup are scoped only to the request's linked leads;
- withdrawal verification cannot be redirected to a newly supplied phone/email.

Do not expose a public unauthenticated revocation RPC. Do not describe an internal support workflow as available until the operator interface and procedures exist.

## 3. PR #224 — OTP integration requirements

Current PR source includes a crypto helper and an isolated SQL persistence migration, but `supabase/functions/buyer-request/index.ts` does not import or call the OTP helper. Its SQL migration creates service-role-only table access and RPCs, while live production has no OTP table/RPC. The helper's provider adapter is null by default and tests currently demonstrate `provider_not_configured`.

Required two-phase buyer API:
- `POST action=otp_start`: validate category/contact/consent payload shape, normalize destination, generate challenge UUID and cryptographically random six-digit code, HMAC the challenge-bound code, hash the normalized destination with a server secret, persist challenge via service-role RPC, then call a configured provider adapter. If secrets/provider are missing or provider send fails, fail closed and mark/expire the challenge; do not report delivery or accept a buyer request.
- `POST action=otp_verify`: verify challenge UUID + destination binding + code through the atomic DB RPC. Only after a successful one-time consume, issue a short-lived server-signed verification proof bound to the challenge and destination.
- Final buyer submission must require that proof, validate signature/expiry/destination binding server-side, and consume it atomically in the same transaction as the buyer request submission. Do not accept a client boolean such as `verified=true`.

Provider configuration:
- explicit server-only provider adapter and credentials; no public env variables;
- support only the verified channel; never log OTP, destination plaintext, or provider payload;
- no fallback to “verified” if provider is absent, errors, or returns no receipt;
- provider receipt IDs are safe operational metadata, not proof of successful OTP verification.

Required tests:
- OTP start/verify integrated through the actual Edge Function handler with provider mocked at the adapter boundary;
- missing secret, missing provider, provider exception, empty receipt => no verified state and no buyer submission;
- challenge ID and destination channel binding;
- five wrong attempts, concurrent attempts, fifth-attempt lock, expiry, replay, double verification;
- two concurrent correct verifications => exactly one success;
- concurrent start calls enforce per-destination cooldown/rate cap;
- proof expiry, signature tampering, destination substitution, replay, and proof/request transaction race;
- SQL tests run in isolated CI only, with grants checked for anon/authenticated/PUBLIC/service_role.

The current helper-only tests and SQL tests do not establish these end-to-end properties. Do not deploy the OTP migration or send real OTPs during remediation.

## 4. PR #228 — dependency order

Verified ancestry:
- #225 head is `b6edafb44b50f12d30080a3a4a36407d2964a2e0`, based on `feat/owner-verified-buyer-request-leads`.
- #226 head is `9fa2882f38fe4d6452dcbd709f9e271e58d9debd`, based on an earlier `feat/buyer-contact-preference-crm-dec22` commit `2ce713fca07d8939bd59f3729cc6def8a9923bbe`.
- #228 head is `4649267bf1ebb8d655613e7599c55c203fa88925`, based on the exact #225 head.
- #226 and #228 diverge: their common base is `2ce713f`; #226 is 15 commits behind #228 and #228 is 25 commits ahead of #226 by GitHub compare metadata.
- #228 includes CRM preference SQL tests, follow-up owner RLS fixtures, buyer-request concurrency tests, and validation tests; #226 contains a different validation/concurrency/workflow patch. File-level overlap means they must be reviewed as patches, not blindly merged together.

Safe dependency sequence:
1. Review/resolve #225 as the foundation (do not merge automatically).
2. Compare #226's validation changes against the equivalent files on #228's base and head; carry forward only missing tests/guards, avoiding duplicate or reverted changes.
3. Retain #228's owner-RLS and CRM integration tests after checking they match the final #225 schema.
4. Re-run full workflows on the resulting exact head; only then consider base retargeting to the agreed integration branch.
5. No direct retarget to `main` until the complete prerequisite stack and migration history are reconciled.

## Release safeguards
- #229 and #230 must remain draft and unmerged.
- No production database writes, migration application, Edge Function deployment, merge, buyer submission, real OTP send, quota bypass, or production deployment.
- Progress remains 116/236 pending recovery of the exact original manifest.
