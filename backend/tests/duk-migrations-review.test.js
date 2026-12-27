import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
const migration=readFileSync(new URL("../../supabase/migrations/20261224130000_ai_dukaan_inventory_foundation.sql",import.meta.url),"utf8");
const commercial=readFileSync(new URL("../../supabase/migrations/20261224140000_ai_dukaan_purchases_sales_returns.sql",import.meta.url),"utf8");

test("Batch 3 migration uses a real whitespace regex and deterministic balance lock order",()=>{
 assert.ok(migration.includes("regexp_replace(trim(name), '\\s+', ' ', 'g')"));
 assert.match(migration,/jsonb_array_elements\(p_lines\) order by \(value ->> 'product_id'\)::uuid/i);
 assert.match(migration,/select quantity into v_balance[\s\S]*for update/i);
 assert.match(migration,/v_balance \+ v_delta < 0[\s\S]*negative stock is blocked/i);
 assert.match(migration,/before update or delete on public\.duk_stock_movements/i);
 assert.match(migration,/before update or delete on public\.duk_stock_transactions/i);
});

test("Batch 4 stock key is namespaced away from commercial document keys",()=>{
 assert.ok(commercial.includes("md5('duk-doc-stock:'||p_business_id::text||':'||p_document_type||':'||p_idempotency_key)"));
 assert.match(commercial,/pg_advisory_xact_lock\(hashtextextended/i);
 assert.match(commercial,/Duplicate product lines are not allowed/i);
});

test("Batch 4 rejects cross-business parents and requires authenticated owner before posting",()=>{
 assert.match(commercial,/foreign key\(business_id,supplier_id\) references public\.duk_suppliers\(business_id,id\)/i);
 assert.match(commercial,/foreign key\(business_id,product_id\) references public\.duk_products\(business_id,id\)/i);
 assert.match(commercial,/owner_user_id=v_user/i);
 assert.match(commercial,/revoke all on function public\.duk_post_inventory_document[\s\S]*from public,anon/i);
});

const migrationDir=new URL("../../supabase/migrations/",import.meta.url);
const migrationFiles=readdirSync(migrationDir).filter(name=>name.endsWith(".sql"));
test("migration versions are unique across the repository",()=>{
 const versions=migrationFiles.map(name=>name.split("_")[0]);
 const duplicates=versions.filter((version,index)=>versions.indexOf(version)!==index);
 assert.deepEqual([...new Set(duplicates)],[]);
 assert.ok(migrationFiles.includes("20261206120100_urbanleads_buyer_request_rate_limit_lock.sql"));
 assert.ok(migrationFiles.includes("20261206120200_urbanleads_configurable_discovery_cadence.sql"));
});
