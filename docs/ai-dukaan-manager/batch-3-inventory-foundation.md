# AI Dukaan Manager — Batch 3 inventory foundation

This migration is a branch-only implementation draft. It has not been applied to any Supabase project.

## Scope
- Shop-scoped categories, products, SKUs, barcode mappings and inventory locations.
- Stock balances and immutable stock transaction/movement ledger.
- Atomic owner-checked stock posting RPC with idempotency and row locking.
- RLS policies that scope each row through the existing businesses.owner_user_id relationship.

## Safety
- No production migration or deployment is part of this change.
- Authenticated users can read their shop's ledger but cannot write balances, transactions or movements directly.
- Stock posting is performed through duk_post_stock_transaction.
- Corrections must be represented as new movements, not edits to historical ledger rows.

## Validation
- The Node test is a static migration-contract test.
- It does not replace execution against an isolated PostgreSQL/Supabase test database.
- Before applying anywhere, validate the migration in an isolated test database and review the policies and function grants.
