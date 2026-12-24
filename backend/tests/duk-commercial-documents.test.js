import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const batch3 = readFileSync(new URL("../../supabase/migrations/20261224130000_ai_dukaan_inventory_foundation.sql", import.meta.url), "utf8");
const batch4 = readFileSync(new URL("../../supabase/migrations/20261224140000_ai_dukaan_purchases_sales_returns.sql", import.meta.url), "utf8");

test("Batch 3 inventory foundation keeps stock writes behind an owner-checked, idempotent RPC", () => {
  for (const table of ["duk_categories","duk_products","duk_product_barcodes","duk_inventory_locations","duk_stock_transactions","duk_stock_balances","duk_stock_movements"]) {
    assert.match(batch3, new RegExp("alter table public\\." + table + " enable row level security", "i"));
  }
  assert.match(batch3, /b\.owner_user_id = v_user_id/i);
  assert.match(batch3, /unique \(business_id, idempotency_key\)/i);
  assert.match(batch3, /on conflict \(business_id, idempotency_key\) do nothing/i);
  assert.match(batch3, /idempotency key was already used with a different request/i);
  assert.match(batch3, /for update/i);
  assert.match(batch3, /before update or delete/i);
  assert.match(batch3, /revoke all on function public\.duk_post_stock_transaction[\s\S]*from public, anon/i);
});

test("Batch 4 adds all commercial, supplier and return records with same-business composite FKs", () => {
  for (const table of ["duk_suppliers","duk_supplier_products","duk_purchases","duk_purchase_items","duk_sales","duk_sale_items","duk_purchase_returns","duk_purchase_return_items","duk_sales_returns","duk_sales_return_items","duk_stock_adjustments","duk_stock_adjustment_items"]) {
    assert.match(batch4, new RegExp("create table public\\." + table + "\\b", "i"));
    assert.match(batch4, new RegExp("alter table public\\." + table + " enable row level security|alter table public\\.%I enable row level security", "i"));
  }
  assert.match(batch4, /foreign key\(business_id,supplier_id\) references public\.duk_suppliers\(business_id,id\)/i);
  assert.match(batch4, /foreign key\(business_id,product_id\) references public\.duk_products\(business_id,id\)/i);
});

test("Supplier master writes are owner-scoped and child supplier-product links are business-validated", () => {
  assert.match(batch4, /duk_suppliers_owner_insert[\s\S]*owner_user_id=\(select auth\.uid\(\)\)/i);
  assert.match(batch4, /duk_supplier_products_owner_insert[\s\S]*duk_suppliers s[\s\S]*duk_products p/i);
  assert.match(batch4, /grant select,insert,update,delete on public\.duk_suppliers,public\.duk_supplier_products to authenticated/i);
});

test("Document posting checks authenticated business ownership and uses atomic ledger RPC", () => {
  assert.match(batch4, /security definer[\s\S]*set search_path=pg_catalog,public,auth/i);
  assert.match(batch4, /b\.owner_user_id=v_user/i);\n  assert.match(batch4, /p_owner_confirmed boolean default false/i);\n  assert.match(batch4, /p_owner_confirmed is distinct from true[\\s\\S]*Explicit owner confirmation is required/i);
  assert.ok(batch4.includes("public.duk_post_stock_transaction(p_business_id,p_location_id,md5('duk-doc-stock:'"));
  assert.match(batch4, /Idempotency key reused with different payload/i);
  assert.match(batch4, /pg_advisory_xact_lock\(hashtextextended/i);
  assert.match(batch4, /duk_purchases[\s\S]*for update/i);
  assert.match(batch4, /duk_sales[\s\S]*for update/i);
  assert.match(batch4, /revoke all on function public\.duk_post_inventory_document[\s\S]*from public,anon/i);
});

test("Purchases, sales, returns and adjustments have correct stock signs and return quantity caps", () => {
  assert.match(batch4, /if p_document_type='purchase' or p_document_type='sale_return' then v_delta:=v_qty; else v_delta:=-v_qty; end if/i);
  assert.match(batch4, /Purchase return exceeds original purchased quantity/i);
  assert.match(batch4, /Sales return exceeds original sold quantity/i);
  assert.match(batch4, /Adjustment quantity_delta must be non-zero/i);
  assert.match(batch4, /Duplicate product lines are not allowed/i);
  assert.ok(batch4.includes("md5('duk-doc-stock:'"));
  assert.match(batch4, /negative stock is blocked/i.test(batch3) ? /duk_post_stock_transaction/ : /never-match/);
});


test("Commercial documents reference their stock ledger transaction in the same business",()=>{
 assert.match(batch4,/stock_transaction_business_fk/i);
});
