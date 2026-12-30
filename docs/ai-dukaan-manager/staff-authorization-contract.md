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


## Full authorization inventory review (branch SHA de1121f1a778d041a7c7bffde7173312f8804ce7)

The complete AI Dukaan migration chain was reviewed as a set. Owner-scoped RLS is present on catalogue/barcodes/locations/stock read models, suppliers and supplier products, alert settings and expiry lots, purchase-order and receipt read models, transfer/count records, FEFO allocation audit, PO/receipt/return/transfer/adjustment/sale audit events, payment/refund audit events, customers/customer-sale events, and collection follow-ups. Document posting tables and internal ledger paths are separately restricted through grants and owner-checked wrapper RPCs; views expose owner-scoped data. The two-owner fixture additionally performs a catalog-wide audit of every AI Dukaan SECURITY DEFINER function for pinned search_path, anon denial, and an explicit authenticated RPC allowlist.

The owner-facing RPC allowlist reviewed as a complete set is: inventory document posting; purchase-order create/transition/receipt; stock transfer; expiry-lot registration; stock count; low-stock acknowledgement; sale payment; sale-payment refund; sale/customer assignment; and customer collection follow-up. Trigger/audit internals and raw ledger primitives are not staff-facing entry points. Service-role remains a trusted backend principal with BYPASSRLS, not an interactive staff role.

**G-13 implementation decision:** the isolated role contract remains a proposal, not an application authorization feature. The role matrix needs explicit owner approval before introducing membership records, new RLS predicates, and permission checks across every listed RPC. The current code therefore remains owner-only; no staff principal can read or write AI Dukaan application data.

## G-20 deterministic and concurrency follow-up

The FEFO trigger already orders eligible lots by `expires_on, created_at, id` and locks selected rows with `FOR UPDATE`; sale document posting serializes identical idempotency keys and returns the original document before creating a second sale item. New tests assert the equal-expiry UUID tie-break, identical sale retry without duplicate allocation, changed-payload retry rejection, and a two-session race for one final eligible lot. These are disposable PostgreSQL CI assertions only.


## Approved implementation (2026-12-30)

The user approved the Owner / Manager / Operator / Viewer matrix. Application implementation is in branch-only migration `20261230110000_ai_dukaan_staff_membership_authorization.sql`. It introduces owner-managed memberships, a fail-closed permission helper, additive staff RLS read policies, limited insert/update policies for operational master data, and per-RPC permission guards. Payments, refunds, collection promise recording, staff administration and deletes remain owner-only. Service-role authorization requires the explicit server JWT role claim and remains a trusted backend principal; never expose its key to browsers.

The real application test `backend/tests/postgres/ai-dukaan-staff-authorization.sql` targets the membership table, helper and actual `duk_products` RLS policy in disposable PostgreSQL 17. It covers owner provisioning, manager/operator/viewer permissions, revoked membership, foreign tenant, anonymous and service role. This migration is not applied to production. Physical device and real-shop acceptance remain untested.
