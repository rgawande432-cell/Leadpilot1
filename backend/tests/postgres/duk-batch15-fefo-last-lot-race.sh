#!/usr/bin/env bash
set -euo pipefail
shop='22222222-2222-4222-8222-222222222222'
owner='11111111-1111-4111-8111-111111111111'
product_id="$(psql -X -v ON_ERROR_STOP=1 -Atq -c "insert into public.duk_products(business_id,name,sku,base_unit) values ('$shop','FEFO final-lot race','FEFO-LAST-LOT','piece') returning id")"
location_id="$(psql -X -v ON_ERROR_STOP=1 -Atq -c "insert into public.duk_inventory_locations(business_id,name,location_type) values ('$shop','FEFO final-lot race location','shop') returning id")"
supplier_id="$(psql -X -v ON_ERROR_STOP=1 -Atq -c "insert into public.duk_suppliers(business_id,name) values ('$shop','FEFO final-lot race supplier') returning id")"
seed="$(psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_post_inventory_document(
 '$shop'::uuid,'purchase','$location_id'::uuid,'FEFO-LAST-LOT-SEED-001',
 jsonb_build_array(jsonb_build_object('product_id','$product_id'::uuid,'quantity',1,'unit_cost',1)),
 '$supplier_id'::uuid,null,null,null,current_date,'one-unit FEFO race fixture',true
);
select public.duk_register_expiry_lot(
 '$shop'::uuid,'$product_id'::uuid,'$location_id'::uuid,'FEFO-LAST-LOT',1,current_date+10,'single final unit'
);
SQL
)"
grep -q '"success": true' <<<"$seed" || { echo "FEFO final-lot seed failed" >&2; exit 1; }
tmp_dir="$(mktemp -d)"; trap 'rm -rf "$tmp_dir"' EXIT
keys=('FEFO-LAST-LOT-SALE-A' 'FEFO-LAST-LOT-SALE-B')
pids=()
for i in 0 1; do
 key="${keys[$i]}"
 (
  psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_post_inventory_document(
 '$shop'::uuid,'sale','$location_id'::uuid,'$key',
 jsonb_build_array(jsonb_build_object('product_id','$product_id'::uuid,'quantity',1,'unit_price',2)),
 null,null,null,null,current_date,'competing final-lot sale',true
);
SQL
 ) >"$tmp_dir/$i.log" 2>&1 &
 pids+=("$!")
done
statuses=(0 0)
for i in 0 1; do
 if wait "${pids[$i]}"; then statuses[$i]=0; else statuses[$i]=$?; fi
done
success_count=0; failed_count=0; winner=''
for i in 0 1; do
 if grep -q '"success": true' "$tmp_dir/$i.log"; then
  success_count=$((success_count+1)); winner="${keys[$i]}"
 else
  failed_count=$((failed_count+1))
  grep -Eqi 'Insufficient non-expired lot quantity|23514' "$tmp_dir/$i.log" || {
   echo "Unexpected FEFO race loser error:" >&2; cat "$tmp_dir/$i.log" >&2; exit 1;
  }
 fi
done
[[ "$success_count" == "1" && "$failed_count" == "1" ]] || {
 echo "Expected exactly one sale to consume the final lot; successes=$success_count failures=$failed_count" >&2
 cat "$tmp_dir"/*.log >&2; exit 1;
}
replay="$(psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_post_inventory_document(
 '$shop'::uuid,'sale','$location_id'::uuid,'$winner',
 jsonb_build_array(jsonb_build_object('product_id','$product_id'::uuid,'quantity',1,'unit_price',2)),
 null,null,null,null,current_date,'competing final-lot sale',true
);
SQL
)"
grep -q '"duplicate": true' <<<"$replay" || { echo "Winning sale retry was not idempotent: $replay" >&2; exit 1; }
remaining="$(psql -X -Atq -c "select remaining_quantity from public.duk_expiry_lots where business_id='$shop' and product_id='$product_id' and lot_code='FEFO-LAST-LOT'")"
allocations="$(psql -X -Atq -c "select coalesce(sum(quantity),0) from public.duk_expiry_lot_allocations where business_id='$shop' and product_id='$product_id'")"
allocation_rows="$(psql -X -Atq -c "select count(*) from public.duk_expiry_lot_allocations where business_id='$shop' and product_id='$product_id'")"
sales="$(psql -X -Atq -c "select count(*) from public.duk_sales where business_id='$shop' and idempotency_key in ('FEFO-LAST-LOT-SALE-A','FEFO-LAST-LOT-SALE-B')")"
balance="$(psql -X -Atq -c "select quantity from public.duk_stock_balances where business_id='$shop' and product_id='$product_id' and location_id='$location_id'")"
[[ "$remaining" == "0.000" && "$allocations" == "1.000" && "$allocation_rows" == "1" && "$sales" == "1" && "$balance" == "0.000" ]] || {
 echo "FEFO final-lot invariant mismatch remaining=$remaining allocations=$allocations rows=$allocation_rows sales=$sales balance=$balance" >&2; exit 1;
}
echo "PASS: competing sales consumed the final eligible lot once; failed sale rolled back; winner retry did not double-allocate."
