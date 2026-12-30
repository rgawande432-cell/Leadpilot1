# AI Dukaan Manager staff authorization contract (proposal)

**Status:** design + disposable contract tests only. No application staff support is enabled by this document or its test fixture.

## Existing authorization baseline inspected at 66cf731082432fc4b4cff326242313375949fc97

- The inventory foundation and downstream AI Dukaan migrations authorize authenticated access through `businesses.owner_user_id = auth.uid()`.
- Owner checks are repeated inside `SECURITY DEFINER` posting RPCs; pinned search paths are present.
- RLS on inventory, purchasing, stock, expiry, sales, payment and collection tables/views is owner-scoped.
- The raw stock-ledger primitive is revoked from anon/authenticated and granted to service_role; owner-facing wrapper RPCs perform their own owner checks.
- The disposable CI bootstrap creates anon, authenticated and BYPASSRLS service_role. It has no staff membership table or auth role-claims helper.
- Therefore there is no existing authorized staff principal, no restricted staff role, and no staff lifecycle/revocation contract in the application.

## Minimal proposed role contract

Membership is per business, keyed by `(business_id,user_id)`, with role `manager | operator | viewer`, active/revoked state, inviter, created/updated timestamps, and optional expiry. The owner remains the ultimate administrator and cannot be demoted by a membership row.

| Permission | Owner | Manager | Operator | Viewer |
|---|---:|---:|---:|---:|
| Inventory read | yes | yes | yes | yes |
| Inventory write (count/transfer/adjustment) | yes | yes | yes | no |
| Sales read/write and returns | yes | yes | yes | read only |
| Purchasing and supplier management | yes | yes | no | no |
| Customer collections / financial read | yes | yes | no | read only |
| Invite/revoke/change staff roles | yes | no | no | no |
| Owner-only settings / destructive administration | yes | no | no | no |

A manager is operationally broad but cannot grant privileges to another identity. An operator can run approved stock and sales workflows but cannot access supplier purchasing or customer collections. A viewer is read-only. Additional roles should not be added without a separate permission rationale.

## Required implementation invariants before application rollout

1. A single audited `duk_business_has_permission(business_id, permission)` helper (or equivalent) must resolve `auth.uid()`, verify business ownership first, then active membership, and fail closed for null identity, unknown permission, expired/revoked membership, or foreign business.
2. The helper must use a pinned search path and a carefully reviewed SECURITY DEFINER owner; membership table access is not directly granted to authenticated users.
3. Every owner-only table policy and every SECURITY DEFINER RPC must be reviewed together. No blanket authenticated grant or owner-check removal. Each RPC gets an explicit permission key; high-risk money, refunds, staff admin and business settings remain owner-only unless separately approved.
4. Membership changes are owner-only, auditable, and revocation takes effect immediately for subsequent statements/RPCs. No self-invite, self-role escalation, or cross-business membership.
5. Service-role access remains server-only, never exposed to browsers, and every backend entry point still validates the requested business/tenant before privileged work.
6. Direct ledger, payment/refund, audit-event and FEFO trigger internals remain inaccessible to authenticated clients. Staff call only owner-confirmed public workflow RPCs whose permission checks are explicit.
7. Tests cover owner, manager, operator, viewer, revoked member, foreign owner, anonymous and service_role; read and write RLS, every sensitive RPC, cross-tenant IDs, role escalation, revoked sessions, and concurrent revoke-vs-write.

## Executable contract fixture and its boundary

`backend/tests/postgres/ai-dukaan-staff-authorization-contract.sql` creates a temporary test schema inside a transaction, models the proposed permission matrix, and tests the actor classes above. It rolls back. It does **not** exercise production AI Dukaan RLS policies or enable staff access. A later separately reviewed migration must replace this contract fixture with tests against the actual membership table, policies and RPCs before G-13 can be marked closed.

## Follow-up review of G-10 / G-18 / G-20 / G-22 at this baseline

- **G-10:** Browser E2E asserts an unavailable `duk_stock_balances` read blocks count preparation and never invokes the post-count RPC; existing Shop Twin tests assert error instead of fabricated zero. Remaining limitation: simulated Supabase error, not actual device/network/RLS behavior.
- **G-18:** PostgreSQL integration reconciles opening stock, transfer, negative adjustment, physical count, per-location balance vs movement sum, audit cardinality and duplicate retry. Remaining cases worth adding: stale expected-quantity conflict must leave no ledger delta; zero-delta count must be idempotent without a movement; mismatched idempotency payload must be rejected.
- **G-20:** FEFO test covers expired exclusion, current-date eligibility, future lot ordering, insufficient eligible stock rollback and lot balance preservation. Remaining cases: deterministic tie-break for equal expiry dates, concurrent sales against the final eligible lot, and idempotent sale retry must not double-consume lots.
- **G-22:** Collection lifecycle checks partial/final payment, event totals, activity feed, outstanding zero, and promise allocation cleared. Remaining cases: overpayment/customer credit, partial refund reopening outstanding, refund over remaining refundable amount, and multiple promises vs partial collections.

No physical handset or shop pilot is represented by these CI fixtures.


## Exact-SHA edge-case follow-up

PostgreSQL 17 integration now asserts stale stock-count conflict with zero ledger writes, no-op count idempotency without a movement, and rejection of a changed payload under an existing count idempotency key. Collection lifecycle coverage also rejects payment above outstanding and payment after settlement without creating payment events. The integrated day-close fixture rejects a refund above the original payment's remaining refundable amount and verifies the immutable refund ledger is unchanged. These are automated database assertions only; they do not establish physical device or shop acceptance.
