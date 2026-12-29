# AI Dukaan disposable staging validation bundle

Baseline: `f9f5a39ba7d4f408e884ea767a8caec558bf1970`  
Branch: `test/ai-dukaan-staging-validation-f9f5` (created from the baseline SHA; isolated test-only branch)  
Scope: disposable PostgreSQL and local Edge Function contract tests only.

## Safety boundary

- Never point these scripts at the connected Supabase project, production, or any shared database.
- Do not run `supabase db push`, `supabase migration up`, `supabase functions deploy`, or any hosted migration/function command.
- Do not use production credentials, real buyer records, real phone numbers, WhatsApp sending, or production business IDs.
- This bundle does not change application runtime code or migration SQL.
- Use synthetic tenants and test-only records. Destroy the disposable database after the run.

## Migration manifest and dependency order

See `ai-dukaan-migration-manifest.json`. At baseline there are 88 migration files: 41 non-AI-Dukaan shared migrations followed by 47 AI Dukaan migrations. Apply the entire repository migration set in timestamp/filename order on a clean disposable Supabase-compatible environment. The five buyer-engine/privacy migration candidates listed in the manifest are not the entire shared prelude.

Important: the existing GitHub workflow uses a synthetic `backend/tests/postgres/bootstrap.sql` then executes the 47 AI Dukaan migrations. That bootstrap creates only minimal `auth.users`, `auth.uid()`, and `businesses` fixtures. It is a purpose-built SQL integration harness, not a complete clean Supabase schema. Do not assume it proves all 41 shared migrations or the live project schema are present.

Before a full clean-stack rehearsal, identify the authoritative base schema that creates all pre-existing public tables referenced by the shared migrations (including `businesses`, `leads`, and auth integration). If that baseline is not in the repository, record it as an external staging prerequisite; do not fabricate replacement DDL.

## Disposable PostgreSQL 17 plan

Use an isolated local PostgreSQL 17 container or the ephemeral service in `.github/workflows/backend-lead-tests.yml`. The CI workflow is the source of truth for the established test bootstrap and migration order.

Example local harness (only after confirming Docker is local and disposable):

```bash
docker run --rm --name ai-dukaan-pg -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=urbanleads_test \
  -p 55432:5432 postgres:17
```

In a separate terminal, from the repository root:

```bash
export PGHOST=127.0.0.1 PGPORT=55432 PGUSER=postgres \
  PGPASSWORD=postgres PGDATABASE=urbanleads_test
psql -v ON_ERROR_STOP=1 -f backend/tests/postgres/bootstrap.sql
```

Then execute the 47 AI migration files in manifest order, one file per command, stopping at the first failure. Do not use a glob that mixes unrelated migrations or changes the order. The checked-in workflow already lists the exact 47 command sequence and then executes the existing SQL integration/security suite.

After the AI migrations, run in order:
1. `backend/tests/postgres/ai-dukaan-integration.sql`
2. Existing batch SQL tests in `.github/workflows/backend-lead-tests.yml`
3. `backend/tests/postgres/ai-dukaan-two-owner-rpc-security.sql`
4. `backend/tests/postgres/ai-dukaan-two-owner-rpc-security-extra.sql` (new missing-RPC negative assertions)
5. Existing concurrency scripts from the workflow.

Run `backend/tests/duk-whatsapp-order-drafts-policy.test.js` through `cd backend && npm test`. The Deno handler tests in `supabase/functions/duk-whatsapp-order-drafts/index.test.ts` remain a separate runtime contract suite; execute with the repository's pinned Deno toolchain if available. No network or hosted credentials are needed for the pure policy tests.

## RPC coverage matrix

| RPC | Existing coverage | Extra explicit foreign-owner assertion |
|---|---|---|
| `duk_post_inventory_document` | integration + two-owner | Existing |
| `duk_create_purchase_order` | PO concurrency + two-owner | Existing |
| `duk_transition_purchase_order` | PO lifecycle/concurrency + two-owner | Existing |
| `duk_receive_purchase_order` | receipt concurrency/audit | Added (extra two-owner SQL; foreign-owner check before PO/line lookup) |
| `duk_post_stock_transfer` | transfer concurrency/audit | Added |
| `duk_register_expiry_lot` | expiry replay/concurrency/audit | Added |
| `duk_post_stock_count` | count concurrency/audit | Added |
| `duk_acknowledge_low_stock_alert` | acknowledgement concurrency/audit | Added |
| `duk_record_sale_payment` | payment concurrency/audit + two-owner | Existing |
| `duk_record_sale_payment_refund` | refund concurrency/audit | Added |
| `duk_assign_sale_customer` | customer assignment concurrency/audit | Added |
| `duk_record_customer_collection_followup` | follow-up concurrency/audit + two-owner | Existing |

The extra SQL intentionally supplies synthetic, nonexistent child identifiers. Each RPC must reject the foreign business owner before looking up child rows. If a function's guard order changes, the test must fail for a non-authorization error rather than being weakened.

## WhatsApp draft contract

The new Node test file covers the pure draft policy: opt-in, exact consent, verified phone, locality, freshness, revocation, pending withdrawal, phone consistency, deduplication and owner approval/no-send flags. Existing Deno handler tests cover invalid bearer, owner mismatch and withdrawal appearing during request.

Acceptance:
- unauthenticated or wrong-owner handler call returns no buyer details;
- business opt-out produces no drafts;
- any missing/invalid consent, verification, locality, freshness or withdrawal state suppresses the draft;
- only current qualified match data can produce a draft;
- drafts are always `safe_to_send=false`, require owner approval, and no send API is invoked;
- errors resolving withdrawal state fail closed.

## Completion evidence

Record exact commit SHA, PostgreSQL version, migration-by-migration result, SQL test output, Node test count, Deno test count, and redacted logs. A successful disposable test run does not certify the connected Supabase project or production.
