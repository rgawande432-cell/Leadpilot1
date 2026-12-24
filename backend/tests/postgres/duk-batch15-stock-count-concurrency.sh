#!/usr/bin/env bash
set -euo pipefail
shop='22222222-2222-4222-8222-222222222222'
product_id="$(psql -v ON_ERROR_STOP=1 -Atqc "insert into public.duk_products(business_id,name,sku,base_unit) values ('$shop','Batch 15 concurrent count','B15-CONC-SKU','piece') returning id")"
location_id="$(psql -v ON_ERROR_STOP=1 -Atqc "insert into public.duk_inventory_locations(business_id,name,location_type) values ('$shop','Batch 15 concurrent count location','shop') returning id")"
seed="$(psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select public.duk_post_stock_transaction(
 '$shop'::uuid,'$location_id'::uuid,'B15-CONC-SEED-0001','purchase',
 jsonb_build_array(jsonb_build_object('product_id','$product_id'::uuid,'quantity_delta',50))
);
SQL
)"
grep -q '"success": true' <<<"$seed" || { echo "Batch 15 stock-count seed transaction was not authenticated" >&2; exit 1; }
tmp_dir="$(mktemp -d)"; trap 'rm -rf "$tmp_dir"' EXIT
pids=()
for i in $(seq 1 12); do
 psql -v ON_ERROR_STOP=1 -Atqc "set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false); select public.duk_post_stock_transaction('$shop','$location_id','B15-CONCURRENT-01','manual_adjustment',jsonb_build_array(jsonb_build_object('product_id','$product_id','quantity_delta',-5)));" >"$tmp_dir/$i.log" &
 pids+=("$!")
done
for pid in "${pids[@]}"; do wait "$pid"; done
balance="$(psql -v ON_ERROR_STOP=1 -Atqc "select quantity from public.duk_stock_balances where business_id='$shop' and product_id='$product_id' and location_id='$location_id'")"
count="$(psql -v ON_ERROR_STOP=1 -Atqc "select count(*) from public.duk_stock_transactions where business_id='$shop' and idempotency_key='B15-CONCURRENT-01'")"
[[ "$balance" == "45" || "$balance" == "45.000" ]] || { echo "Expected balance 45, got $balance" >&2; exit 1; }
[[ "$count" == "1" ]] || { echo "Expected one count transaction, got $count" >&2; exit 1; }
echo "PASS: 12 concurrent identical physical-count adjustments changed stock exactly once."
