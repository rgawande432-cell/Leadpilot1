import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const html=readFileSync(new URL("../../ai-dukaan-manager.html",import.meta.url),"utf8");
const expiry=readFileSync(new URL("../../supabase/migrations/20261228160000_ai_dukaan_expiry_owner_confirmation.sql",import.meta.url),"utf8");
const creation=readFileSync(new URL("../../supabase/migrations/20261228170000_ai_dukaan_creation_idempotency.sql",import.meta.url),"utf8");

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

test("catalogue, location and customer timeout retries reconcile committed records",()=>{
 assert.match(html,/operationKey\("location-create"/);
 assert.match(html,/operationKey\("catalogue-import"/);
 assert.match(html,/operationKey\("customer-create"/);
 assert.match(html,/duk_inventory_locations"\)\.select\("id,name,location_type"\)/);
 assert.match(html,/duk_products"\)\.select\("id,sku,name,base_unit/);
 assert.match(html,/duk_customers"\)\.select\("id,display_name,phone,email,created_by"\)/);
});
test("FEFO forced audit failure fixture asserts atomic rollback",()=>{
 const sql=readFileSync(new URL("./postgres/ai-dukaan-batch15-fefo-audit.sql",import.meta.url),"utf8");
 assert.match(sql,/forced FEFO audit insert failure/);
 assert.match(sql,/FEFO lot decrement survived failed allocation audit insert/);
 assert.match(sql,/Sale item survived failed FEFO allocation audit insert/);
});

test("catalogue, location and customer creation use persistent request keys and database RPCs",()=>{
 assert.match(html,/persistAcrossSessions\?localStorage:sessionStorage/);
 assert.match(html,/operationKey\("location-create"[^\n]*true\)/);
 assert.match(html,/operationKey\("catalogue-import"[^\n]*true\)/);
 assert.match(html,/operationKey\("customer-create"[^\n]*true\)/);
 assert.match(html,/db\.rpc\("duk_create_inventory_location"/);
 assert.match(html,/db\.rpc\("duk_import_catalogue"/);
 assert.match(html,/db\.rpc\("duk_create_customer"/);
 assert.doesNotMatch(html,/db\.from\("duk_inventory_locations"\)\.insert/);
 assert.doesNotMatch(html,/db\.from\("duk_products"\)\.insert/);
 assert.doesNotMatch(html,/db\.from\("duk_customers"\)\.insert/);
});

test("creation receipt table is private and database RPCs enforce tenant and confirmation",()=>{
 assert.match(creation,/create table if not exists public\.duk_creation_idempotency/);
 assert.match(creation,/primary key \(business_id, operation_type, idempotency_key\)/);
 assert.match(creation,/alter table public\.duk_creation_idempotency enable row level security/);
 assert.match(creation,/revoke all on public\.duk_creation_idempotency from public, anon, authenticated/);
 assert.equal((creation.match(/p_owner_confirmed is distinct from true/g)||[]).length,3);
 assert.equal((creation.match(/b\.owner_user_id=v_user/g)||[]).length,3);
 assert.match(creation,/on conflict do nothing/);
 assert.match(creation,/Idempotency key was already used with a different payload/);
});
