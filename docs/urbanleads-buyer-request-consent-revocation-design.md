# UrbanLeads buyer-request consent revocation — design note (no migration applied)

## Verified current production shape

The current `public.urbanleads_buyer_requests` table has non-null `consent_at` and `consent_text`, but no revocation timestamp, revocation actor, revocation reason, or consent state. The current pending matcher selects rows when `consent_at IS NOT NULL` and `consent_text IS NOT NULL`; it does not have a revocation predicate. It is a service-role-only function. Business eligibility is gated by both `public_listing_enabled = true` and `buyer_requests_enabled = true`, non-empty location, location matching, and absence of an existing request/business match. The matcher caps delivery at five businesses.

Consequently, a revoked-consent event cannot currently be persisted on the request, and the existing matcher cannot distinguish active from revoked consent. A mocked revoked request is rejected by the proposed fail-closed model, but that is not current production enforcement.

## Safe future design (requires explicit authorization and a reviewed migration)

1. Keep the original consent evidence immutable: retain `consent_at`, exact `consent_text`, and a consent policy/version identifier.
2. Add a narrowly scoped revocation state, e.g. `consent_revoked_at`, `consent_revocation_reason`, and `consent_revoked_by` (or an append-only consent event table). Prefer an append-only event log if audit history and re-consent cycles are required.
3. Revoke through an authenticated owner/requester-scoped RPC that verifies `auth.uid()` against the request owner; do not accept caller-supplied owner IDs as authority. Use a row lock and make repeated revocation idempotent.
4. Update the service-role matcher to require active consent (`consent_at IS NOT NULL`, `consent_text IS NOT NULL`, and no effective revocation after the latest valid re-consent). Re-check consent immediately before lead insertion in the same transaction/locked row scope.
5. If revocation occurs after matches were created, mark those matches as withdrawn, suppress pending notifications/follow-ups, and provide an auditable CRM state change. Do not erase the original consent record.
6. Re-consent must be a new explicit event; never clear a revocation timestamp or silently reuse an old consent. Define whether a new consent can reactivate prior matches (recommended: no; only future matching).
7. Add RLS/privilege tests: requester can revoke only their own request; business owners cannot revoke another request; anon cannot revoke; service matcher can read the event state; no public execute on privileged functions.
8. Test races: revocation commits before matcher lock (no CRM insert); matcher holds lock and commits first (revocation takes effect for subsequent notifications/follow-ups); duplicate revocation; revoke then re-consent; stale retry; duplicate match and five-business cap.

## Current behavior until approved implementation

- Submission requires explicit boolean consent (`value === true`).
- The current schema requires consent evidence at insert time.
- The matcher currently filters non-null consent fields only.
- Do not claim revocation is enforced. Until the schema/RPC/matcher change is authorized and deployed, provide a manual operational suppression path and do not promise automatic withdrawal.
- This design note is documentation only. It does not change schema, data, policies, RPCs, cron, or production behavior.
