import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const migration=readFileSync(new URL("../../supabase/migrations/20261224160000_ai_dukaan_reorder_purchase_orders.sql",import.meta.url),"utf8");
const receivingMigration=readFileSync(new URL("../../supabase/migrations/20261224170000_ai_dukaan_purchase_order_receiving.sql",import.meta.url),"utf8");
const concurrency=readFileSync(new URL("postgres/concurrency.sh",import.meta.url),"utf8");
const html=readFileSync(new URL("../../ai-dukaan-manager.html",import.meta.url),"utf8");

test("Batch 8 reorder recommendations are advisory, tenant-keyed and use demand, stock and supplier lead time",()=>{
 assert.match(migration,/create or replace view public\.duk_reorder_recommendations/);
 assert.match(migration,/security_invoker=true/);
 assert.match(migration,/duk_demand_intelligence/);
 assert.match(migration,/duk_supplier_products/);
 assert.match(migration,/b\.quantity <= p\.reorder_level/);
 assert.doesNotMatch(migration,/update public\.duk_stock_balances/);
});

test("purchase orders enforce business-scoped supplier/product mappings and idempotent creation",()=>{
 assert.match(migration,/unique\(business_id,idempotency_key\)/);
 assert.match(migration,/pg_advisory_xact_lock/);
 assert.match(migration,/Supplier is not mapped to every ordered product/);
 assert.match(migration,/Explicit owner confirmation is required/);
 assert.match(migration,/foreign key\(business_id,supplier_id\)/);
 assert.match(migration,/foreign key\(business_id,product_id\)/);
});

test("purchase order state changes require owner confirmation and valid transitions",()=>{
 assert.match(migration,/duk_transition_purchase_order/);
 assert.match(migration,/p_action='approve' and v_status='draft'/);
 assert.match(migration,/p_action='send' and v_status='approved'/);
 assert.match(migration,/Invalid purchase order state transition/);
 assert.match(migration,/revoke all on function public\.duk_transition_purchase_order/);
});

test("supplier tracking aggregates only tenant-owned posted purchases and open purchase orders",()=>{
 assert.match(migration,/create or replace view public\.duk_supplier_tracking/);
 assert.match(migration,/public\.duk_purchases/);
 assert.match(migration,/public\.duk_purchase_orders/);
 assert.match(migration,/security_invoker=true/);
});

test("concurrent FEFO stress checks two sales, earliest-lot depletion and ledger reconciliation",()=>{
 assert.match(concurrency,/ci-concurrent-fefo-sale-/);
 assert.match(concurrency,/CI-FEFO-CONCURRENT-EARLY/);
 assert.match(concurrency,/CI-FEFO-CONCURRENT-LATE/);
 assert.match(concurrency,/fefo_consumed/);
 assert.match(concurrency,/fefo_ledger/);
 assert.match(concurrency,/Concurrent FEFO reconciliation failed/);
});

test("procurement UI exposes reorder, owner-confirmed PO actions and supplier tracking",()=>{
 for(const id of ["procurement","refreshProcurement","reorderResults","purchaseOrderResults","supplierTrackingResults","procurementStatus"]) assert.match(html,new RegExp('id="'+id+'"'));
 assert.match(html,/duk_reorder_recommendations/);
 assert.match(html,/duk_create_purchase_order/);
 assert.match(html,/duk_transition_purchase_order/);
 assert.match(html,/duk_supplier_tracking/);
 assert.match(html,/window\.confirm/);
});

test("PO receiving is owner-confirmed, tenant-scoped, idempotent and prevents over-receipt",()=>{
 assert.ok(receivingMigration.includes("create table public.duk_purchase_order_receipts"));
 assert.match(receivingMigration,/supplier_invoice_reference/);
 assert.ok(receivingMigration.includes("unique(business_id,idempotency_key)"));
 assert.match(receivingMigration,/p_owner_confirmed is distinct from true/);
 assert.match(receivingMigration,/pg_advisory_xact_lock/);
 assert.match(receivingMigration,/for update/);
 assert.match(receivingMigration,/Over-receipt rejected/);
 assert.match(receivingMigration,/duk_post_inventory_document/);
 assert.match(receivingMigration,/partially_received/);
 assert.match(receivingMigration,/v_status:='received'/);
 assert.match(receivingMigration,/security_invoker=true/);
 assert.ok(receivingMigration.includes("revoke all on function public.duk_receive_purchase_order"));
});
test("PO receipt UI displays received quantities and requires invoice plus owner confirmation",()=>{
 assert.match(html,/Receive selected quantities/);
 assert.match(html,/Supplier invoice reference/);
 assert.match(html,/duk_receive_purchase_order/);
 assert.match(html,/p_owner_confirmed:true/);
 assert.ok(html.includes("data.status"));
 assert.match(html,/retry key is retained/);
 assert.match(html,/partially_received_order_count/);
});
test("concurrent receipt test covers the PO receipt RPC and ledger/balance reconciliation",()=>{
 assert.match(concurrency,/ci-concurrent-receipt-po/);
 assert.match(concurrency,/ci-concurrent-rec-/);
 assert.match(concurrency,/duk_receive_purchase_order/);
 assert.match(concurrency,/Concurrent PO receipt quantity/);
 assert.ok(concurrency.includes("stock ledger/balance mismatch"));
});
