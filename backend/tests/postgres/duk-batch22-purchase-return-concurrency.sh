#!/usr/bin/env bash
set -euo pipefail
shop='22222222-2222-4222-8222-222222222222'
owner='11111111-1111-4111-8111-111111111111'
product_id="$(psql -X -Atq -c "select id from public.duk_products where business_id='$shop' and name='CI cement bag' limit 1")"
location_id="$(psql -X -Atq -c "select id from public.duk_inventory_locations where business_id='$shop' and name='CI shop' limit 1")"
supplier_id="$(psql -X -Atq -c "insert into public.duk_suppliers(business_id,name,is_active) values ('$shop','CI B22 concurrent supplier',true) returning id")"
[[ -n "$product_id" && -n "$location_id" && -n "$supplier_id" ]] || { echo "Batch 22 supplier fixture missing" >&2; exit 1; }
before_qty="$(psql -X -Atq -c "select coalesce((select quantity from public.duk_stock_balances where business_id='$shop' and product_id='$product_id' and location_id='$location_id'),0)")"
[[ -n "$product_id" && -n "$location_id" ]] || { echo "Batch 22 fixture records missing" >&2; exit 1; }
purchase="$(psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_post_inventory_document('$shop','purchase','$location_id','B22-CONCURRENT-PURCHASE',jsonb_build_array(jsonb_build_object('product_id','$product_id','quantity',2,'unit_cost',100)),'$supplier_id',null,null,'B22-PURCHASE',current_date,'concurrency purchase',true);
SQL
)"
purchase_id="$(psql -X -Atq -c "select id from public.duk_purchases where business_id='$shop' and idempotency_key='B22-CONCURRENT-PURCHASE'")"
[[ -n "$purchase_id" ]] || { echo "Could not create purchase fixture: $purchase" >&2; exit 1; }
tmp_dir="$(mktemp -d)"; trap 'rm -rf "$tmp_dir"' EXIT
pids=()
for i in 1 2; do
 (
  psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_post_inventory_document('$shop','purchase_return','$location_id','B22-CONCURRENT-RETURN',jsonb_build_array(jsonb_build_object('product_id','$product_id','quantity',1,'unit_cost',100)),null,'$purchase_id','Concurrent duplicate supplier return',null,current_date,'same idempotency payload',true);
SQL
 ) >"$tmp_dir/$i.log" 2>&1 &
 pids+=("$!")
done
for pid in "${pids[@]}"; do wait "$pid"; done
return_count="$(psql -X -Atq -c "select count(*) from public.duk_purchase_returns where business_id='$shop' and idempotency_key='B22-CONCURRENT-RETURN'")"
event_count="$(psql -X -Atq -c "select count(*) from public.duk_purchase_return_events where business_id='$shop' and event_type='purchase_return_posted' and return_id=(select id from public.duk_purchase_returns where business_id='$shop' and idempotency_key='B22-CONCURRENT-RETURN')")"
qty="$(psql -X -Atq -c "select quantity from public.duk_stock_balances where business_id='$shop' and product_id='$product_id' and location_id='$location_id'")"
net_once="$(psql -X -Atq -c "select coalesce((select quantity from public.duk_stock_balances where business_id='$shop' and product_id='$product_id' and location_id='$location_id'),0) = $before_qty::numeric + 1")"
[[ "$return_count" == "1" && "$event_count" == "1" && "$net_once" == "t" ]] || { echo "Concurrent purchase return mismatch returns=$return_count events=$event_count net_once=$net_once before=$before_qty" >&2; cat "$tmp_dir"/*.log >&2; exit 1; }
# Different idempotency keys must not collectively return more than the purchase quantity.
purchase2="$(psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_post_inventory_document('$shop','purchase','$location_id','B22-CONCURRENT-PURCHASE-2',jsonb_build_array(jsonb_build_object('product_id','$product_id','quantity',1,'unit_cost',100)),'$supplier_id',null,null,'B22-PURCHASE-2',current_date,'distinct-key return guard',true);
SQL
)"
purchase2_id="$(psql -X -Atq -c "select id from public.duk_purchases where business_id='$shop' and idempotency_key='B22-CONCURRENT-PURCHASE-2'")"
[[ -n "$purchase2_id" ]] || { echo "Could not create second purchase fixture: $purchase2" >&2; exit 1; }
pids=()
for key in B22-DISTINCT-RETURN-A B22-DISTINCT-RETURN-B; do
 (psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_post_inventory_document('$shop','purchase_return','$location_id','$key',jsonb_build_array(jsonb_build_object('product_id','$product_id','quantity',1,'unit_cost',100)),null,'$purchase2_id','Concurrent distinct-key supplier return',null,current_date,'different idempotency keys',true);
SQL
 ) >"$tmp_dir/$key.log" 2>&1 &
 pids+=("$!")
done
for pid in "${pids[@]}"; do wait "$pid" || true; done
wait_ok=0
for key in B22-DISTINCT-RETURN-A B22-DISTINCT-RETURN-B; do
 if grep -q 'ERROR:' "$tmp_dir/$key.log"; then :; else wait_ok=$((wait_ok+1)); fi
done
distinct_count="$(psql -X -Atq -c "select count(*) from public.duk_purchase_returns where business_id='$shop' and idempotency_key in ('B22-DISTINCT-RETURN-A','B22-DISTINCT-RETURN-B')")"
[[ "$wait_ok" == "1" && "$distinct_count" == "1" ]] || { echo "Distinct-key cumulative purchase return guard failed: successes=$wait_ok rows=$distinct_count" >&2; cat "$tmp_dir"/*.log >&2; exit 1; }
echo "PASS: duplicate-key purchase return serialized; distinct-key cumulative return guard successes=$wait_ok rows=$distinct_count (stock quantity $qty)."
