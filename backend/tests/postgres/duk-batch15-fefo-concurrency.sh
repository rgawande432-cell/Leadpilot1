#!/usr/bin/env bash
set -euo pipefail
shop='22222222-2222-4222-8222-222222222222'
owner='11111111-1111-4111-8111-111111111111'
product_id="$(psql -X -Atq -c "insert into public.duk_products(business_id,name,sku,base_unit) values ('$shop','Batch 15 concurrent FEFO','B15-FEFO-CONC','piece') returning id")"
location_id="$(psql -X -Atq -c "insert into public.duk_inventory_locations(business_id,name,location_type) values ('$shop','Batch 15 FEFO concurrent location','shop') returning id")"
supplier_id="$(psql -X -Atq -c "insert into public.duk_suppliers(business_id,name) values ('$shop','Batch 15 FEFO concurrency supplier') returning id")"
seed="$(psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_post_inventory_document(
 '$shop'::uuid,'purchase','$location_id'::uuid,'B15-FEFO-STOCK-SEED',
 jsonb_build_array(jsonb_build_object('product_id','$product_id'::uuid,'quantity',12,'unit_cost',1)),
 '$supplier_id'::uuid,null,null,null,current_date,'FEFO concurrency opening stock',true
);
select public.duk_register_expiry_lot(
 '$shop'::uuid,'$product_id'::uuid,'$location_id'::uuid,'B15-CONCURRENT-LOT',12,current_date+30,'concurrency',true
);
SQL
)"
grep -q '"success": true' <<<"$seed" || { echo "Batch 15 FEFO fixture seed failed" >&2; exit 1; }
tmp_dir="$(mktemp -d)"; trap 'rm -rf "$tmp_dir"' EXIT; pids=()
for i in $(seq 1 12); do
 (
  psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_post_inventory_document(
 '$shop'::uuid,'sale','$location_id'::uuid,'B15-FEFO-SALE-$i',
 jsonb_build_array(jsonb_build_object('product_id','$product_id'::uuid,'quantity',1,'unit_price',1)),
 null,null,null,null,current_date,'concurrent FEFO sale',true
);
SQL
 ) >"$tmp_dir/$i.log" 2>&1 &
 pids+=("$!")
done
for pid in "${pids[@]}"; do wait "$pid"; done
remaining="$(psql -X -Atq -c "select remaining_quantity from public.duk_expiry_lots where business_id='$shop' and product_id='$product_id' and lot_code='B15-CONCURRENT-LOT'")"
allocations="$(psql -X -Atq -c "select coalesce(sum(quantity),0) from public.duk_expiry_lot_allocations where business_id='$shop' and product_id='$product_id'")"
rows="$(psql -X -Atq -c "select count(*) from public.duk_expiry_lot_allocations where business_id='$shop' and product_id='$product_id'")"
balance="$(psql -X -Atq -c "select quantity from public.duk_stock_balances where business_id='$shop' and product_id='$product_id' and location_id='$location_id'")"
[[ "$remaining" == "0.000" && "$allocations" == "12.000" && "$rows" == "12" && "$balance" == "0.000" ]] || { echo "FEFO concurrency mismatch remaining=$remaining allocations=$allocations rows=$rows stock_balance=$balance" >&2; cat "$tmp_dir"/*.log >&2; exit 1; }
echo "PASS: 12 concurrent owner-confirmed sales consumed 12 units exactly once and created 12 FEFO lot allocations."
