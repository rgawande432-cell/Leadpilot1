import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const html=readFileSync(new URL("../../ai-dukaan-manager.html",import.meta.url),"utf8");
const expiry=readFileSync(new URL("../../supabase/migrations/20261228160000_ai_dukaan_expiry_owner_confirmation.sql",import.meta.url),"utf8");

test("payment and refund retries reuse a stable pending operation key",()=>{
 assert.match(html,/operationKey\("payment",saleId/);
 assert.match(html,/p_idempotency_key:paymentOperation\.value/);
 assert.match(html,/operationKey\("refund",paymentId/);
 assert.match(html,/p_idempotency_key:refundOperation\.value/);
 assert.match(html,/paymentOperation\.complete\(\)/);
 assert.match(html,/refundOperation\.complete\(\)/);
});

test("PO creation retries reuse a stable key and one transition control is rendered",()=>{
 assert.match(html,/operationKey\("purchase-order"/);
 assert.match(html,/p_idempotency_key:poOperation\.value/);
 assert.match(html,/poOperation\.complete\(\)/);
 const start=html.indexOf("async function loadProcurement()");
 const end=html.indexOf("async function ",start+20);
 const procurement=html.slice(start,end<0?undefined:end);
 assert.equal((procurement.match(/duk_transition_purchase_order/g)||[]).length,1);
});

test("customer creation retains a stable retry identity until confirmed success",()=>{
 assert.match(html,/operationKey\("customer-create"/);
 assert.match(html,/customerOperation\.complete\(\)/);
});

test("expiry lot RPC rejects calls without explicit owner confirmation",()=>{
 assert.match(expiry,/p_owner_confirmed boolean default false/);
 assert.match(expiry,/p_owner_confirmed is distinct from true/);
 assert.match(expiry,/duk_register_expiry_lot\(uuid,uuid,uuid,text,numeric,date,text,boolean\)/);
 assert.match(html,/p_owner_confirmed:window\.confirm/);
});
