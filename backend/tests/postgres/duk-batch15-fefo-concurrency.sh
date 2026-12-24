#!/usr/bin/env bash
set -euo pipefail
shop='22222222-2222-4222-8222-222222222222'
owner='11111111-1111-4111-8111-111111111111'
product_id="$(psql -v ON_ERROR_STOP=1 -Atqc "insert into public.duk_products(business_id,name,sku,base_unit) values ('$shop','Batch 15 concurrent FEFO','B15-FEFO-CONC','piece') returning id")"
location_id="$(psql -v ON_ERROR_STOP=1 -Atqc "insert into public.duk_inventory_locations(business_id,name,location_type) values ('$shop','Batch 15 FEFO concurrent location','shop') returning id")"
psql -v ON_ERROR_STOP=1 -Atqc "set role authenticated; select set_config('request.jwt.claim.sub','$owner',false); select public.duk_register_expiry_lot('$shop','$product_id','$location_id','B15-CONCURRENT-LOT',12,current_date+30,'concurrency');" >/dev/null
tmp_dir="$(mktemp -d)"; trap 'rm -rf "$tmp_dir"' EXIT; pids=()
for i in $(seq 1 12); do
 (
  sale_id="$(psql -v ON_ERROR_STOP=1 -Atqc "insert into public.duk_sales(business_id,location_id,idempotency_key,request_hash) values ('$shop','$location_id','B15-SALE-$i-0000',md5('b15-sale-$i')) returning id")"
  psql -v ON_ERROR_STOP=1 -Atqc "set role authenticated; select set_config('request.jwt.claim.sub','$owner',false); insert into public.duk_sale_items(business_id,sale_id,product_id,line_no,quantity,unit_price) values ('$shop','$sale_id','$product_id',1,1,1);" 
 ) >"$tmp_dir/$i.log" 2>&1 &
 pids+=("$!")
done
for pid in "${pids[@]}"; do wait "$pid"; done
remaining="$(psql -v ON_ERROR_STOP=1 -Atqc "select remaining_quantity from public.duk_expiry_lots where business_id='$shop' and product_id='$product_id' and lot_code='B15-CONCURRENT-LOT'")"
allocations="$(psql -v ON_ERROR_STOP=1 -Atqc "select coalesce(sum(quantity),0) from public.duk_expiry_lot_allocations where business_id='$shop' and product_id='$product_id'")"
rows="$(psql -v ON_ERROR_STOP=1 -Atqc "select count(*) from public.duk_expiry_lot_allocations where business_id='$shop' and product_id='$product_id'")"
[[ "$remaining" == "0.000" && "$allocations" == "12.000" && "$rows" == "12" ]] || { echo "FEFO concurrency mismatch remaining=$remaining allocations=$allocations rows=$rows" >&2; cat "$tmp_dir"/*.log >&2; exit 1; }
echo "PASS: 12 concurrent sales consumed 12 units exactly once and created 12 immutable lot allocations."
