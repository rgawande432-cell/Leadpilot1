import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = (name) => readFileSync(new URL("../../supabase/migrations/" + name, import.meta.url), "utf8");
const collectionWrite = migration("20261224400000_ai_dukaan_customer_collection_followups.sql");
const collectionStatus = migration("20261224410000_ai_dukaan_customer_collection_followup_status.sql");
const portfolio = migration("20261224420000_ai_dukaan_customer_collection_promise_portfolio.sql");
const forecast = migration("20261224430000_ai_dukaan_customer_collection_promise_forecast.sql");
const exposure = migration("20261224440000_ai_dukaan_customer_collection_promise_exposure.sql");
const priority = migration("20261224450000_ai_dukaan_customer_collection_priority.sql");
const lateness = migration("20261224480000_ai_dukaan_customer_collection_promise_lateness.sql");
const recovery = migration("20261224490000_ai_dukaan_customer_collection_promise_recovery_queue.sql");
const receiving = migration("20261224170000_ai_dukaan_purchase_order_receiving.sql");
const expirySecurity = migration("20261224190000_ai_dukaan_expiry_lot_security.sql");
const stockIntelligence = migration("20261224150000_ai_dukaan_stock_intelligence.sql");
const fefoAudit = migration("20261224200000_ai_dukaan_fefo_allocation_audit.sql");
const payment = migration("20261224310000_ai_dukaan_sale_payment_ledger.sql");
const statement = migration("20261224340000_ai_dukaan_sale_statement_view.sql");
const dashboard = readFileSync(new URL("../../ai-dukaan-manager.html", import.meta.url), "utf8");
const integration = readFileSync(new URL("postgres/duk-collection-lifecycle-integration.sql", import.meta.url), "utf8");

test("collection promise writes serialize per invoice and reject cumulative over-promising", () => {
  assert.match(collectionWrite, /for update of s/i);
  assert.match(collectionWrite, /pg_advisory_xact_lock/i);
  assert.match(collectionWrite, /sum\(promised_amount\)/i);
  assert.match(collectionWrite, /Cumulative promises exceed current invoice outstanding balance/i);
  assert.match(collectionWrite, /Resolve retries before reading the mutable balance/i);
});

test("promise allocation is deterministic and never exceeds live invoice outstanding", () => {
  assert.match(collectionStatus, /partition by f\.business_id,f\.sale_id/i);
  assert.match(collectionStatus, /order by f\.occurred_at,f\.id/i);
  assert.match(collectionStatus, /rows between unbounded preceding and 1 preceding/i);
  assert.match(collectionStatus, /least\(greatest\(promised_amount,0\),greatest\(outstanding_balance-earlier_promised_amount,0\)\)/i);
  for (const [name, source] of [["portfolio", portfolio], ["forecast", forecast], ["exposure", exposure], ["priority", priority], ["lateness", lateness], ["recovery", recovery]]) {
    assert.match(source, /allocated_promise_amount|recoverable_promise_amount/i, name + " must consume capped allocation");
    assert.doesNotMatch(source, /sum\(least\(greatest\(promised_amount,0\),greatest\(outstanding_balance,0\)\)\)/i, name + " must not independently cap every promise");
  }
  assert.match(lateness, /invoice_band_balances/i);
});

test("PO receiving records supplied expiry lots and blocks incomplete lot metadata", () => {
  assert.match(receiving, /Expiry-tracked receipt lines require both lot_code and expires_on/i);
  assert.match(receiving, /expiry-tracked at this location/i);
  assert.match(receiving, /insert into public\.duk_expiry_lots/i);
  assert.match(receiving, /purchase_id,purchase_item_id,lot_code/i);
  assert.match(receiving, /Cannot receive an already expired lot/i);
  assert.match(dashboard, /Supplier lot code \(if expiry-tracked\)/i);
  assert.match(dashboard, /data-po-expires-for/i);
  assert.match(dashboard, /lot_code:lotCode,expires_on:expiresOn/i);
});

test("FEFO allocation and payment reconciliation are connected to posted sales", () => {
  assert.match(stockIntelligence, /create trigger duk_sale_items_consume_expiry_lots_fefo[\s\S]*after insert on public\.duk_sale_items/i);
  assert.match(fefoAudit, /order by x\.expires_on asc,x\.created_at asc,x\.id asc[\s\S]*for update/i);
  assert.match(fefoAudit, /insert into public\.duk_expiry_lot_allocations/i);
  assert.match(payment, /for update/i);
  assert.match(payment, /Payment exceeds remaining sale balance/i);
  assert.match(statement, /duk_sale_payment_events/i);
  assert.match(statement, /duk_sale_payment_refund_events/i);
});

test("disposable PostgreSQL integration test covers receiving, FEFO, payments and capped promises", () => {
  for (const token of ["duk_receive_purchase_order", "LIFECYCLE-LOT-A", "LIFECYCLE-LOT-B", "duk_expiry_lot_allocations", "duk_post_inventory_document", "duk_record_sale_payment", "duk_record_customer_collection_followup", "allocated_promise_amount", "rollback"]) {
    assert.ok(integration.includes(token), "integration fixture must cover " + token);
  }
});
