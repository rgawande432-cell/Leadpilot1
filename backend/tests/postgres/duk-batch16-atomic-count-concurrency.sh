#!/usr/bin/env bash
set -euo pipefail
shop='22222222-2222-4222-8222-222222222222'
owner='11111111-1111-4111-8111-111111111111'
product_id="$(psql -v ON_ERROR_STOP=1 -Atqc "insert into public.duk_products(business_id,name,sku,base_unit) values ('$shop','Batch 16 concurrent count','B16-CONC-SKU','piece') returning id")"
location_id="$(psql -v ON_ERROR_STOP=1 -Atqc "insert into public.duk_inventory_locations(business_id,name,location_type) values ('$shop','Batch 16 concurrent count location','shop') returning id")"
supplier_id="$(psql -v ON_ERROR_STOP=1 -Atqc "insert into public.duk_suppliers(business_id,name) values ('$shop','Batch 16 stock-count concurrency supplier') returning id")"
seed="$(psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_post_inventory_document(
 '$shop'::uuid,'purchase','$location_id'::uuid,'B16-CONC-SEED-0001',
 jsonb_build_array(jsonb_build_object('product_id','$product_id'::uuid,'quantity',20,'unit_cost',1)),
 '$supplier_id'::uuid,null,null,null,current_date,'Stock-count concurrency opening stock',true
);
SQL
)"
grep -q '"success": true' <<<"$seed" || { echo "Batch 16 stock-count seed document was not authenticated" >&2; exit 1; }
tmp_dir="$(mktemp -d)"; trap 'rm -rf "$tmp_dir"' EXIT
pids=()
for i in $(seq 1 12); do
 psql -X -v ON_ERROR_STOP=1 -Atqc "set role authenticated; select set_config('request.jwt.claim.sub','$owner',false); select public.duk_post_stock_count_quarantine_aware('$shop','$location_id','$product_id',20,0,15,null,null,'B16-CONCURRENT-COUNT',true);" >"$tmp_dir/$i.log" &
 pids+=("$!")
done
failed=0
for i in "${!pids[@]}"; do
 if ! wait "${pids[$i]}"; then
  echo "Concurrent count request $((i+1)) failed:" >&2
  cat "$tmp_dir/$((i+1)).log" >&2
  failed=1
 fi
done
if [[ "$failed" -ne 0 ]]; then
 echo "All concurrent count outputs:" >&2
 for log in "$tmp_dir"/*.log; do echo "--- $log" >&2; cat "$log" >&2; done
 exit 1
fi
balance="$(psql -v ON_ERROR_STOP=1 -Atqc "select quantity from public.duk_stock_balances where business_id='$shop' and product_id='$product_id' and location_id='$location_id'")"
operations="$(psql -v ON_ERROR_STOP=1 -Atqc "select count(*) from public.duk_stock_count_operations where business_id='$shop' and idempotency_key='B16-CONCURRENT-COUNT'")"
transactions="$(psql -v ON_ERROR_STOP=1 -Atqc "select count(*) from public.duk_stock_transactions where business_id='$shop' and idempotency_key='COUNT-B16-CONCURRENT-COUNT'")"
echo "Batch 16 concurrent count observed balance=$balance operations=$operations transactions=$transactions"
[[ "$balance" == "15" || "$balance" == "15.000" ]] || { echo "Expected count balance 15, got $balance" >&2; exit 1; }
[[ "$operations" == "1" ]] || { echo "Expected one successful count operation, got $operations" >&2; exit 1; }
[[ "$transactions" == "1" ]] || { echo "Expected one stock adjustment transaction, got $transactions" >&2; exit 1; }
echo "PASS: 12 concurrent retries of one owner-confirmed physical count produced exactly one stock adjustment."
