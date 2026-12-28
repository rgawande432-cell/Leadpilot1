#!/usr/bin/env bash
set -euo pipefail
shop='22222222-2222-4222-8222-222222222222'
owner='11111111-1111-4111-8111-111111111111'
product_id="$(psql -X -Atq -c "select id from public.duk_products where business_id='$shop' and name='CI cement bag' limit 1")"
location_id="$(psql -X -Atq -c "select id from public.duk_inventory_locations where business_id='$shop' and name='CI shop' limit 1")"
[[ -n "$product_id" && -n "$location_id" ]] || { echo "Batch 19 fixture records missing" >&2; exit 1; }
sale="$(psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_post_inventory_document('$shop','sale','$location_id','B19-CONCURRENT-SALE',jsonb_build_array(jsonb_build_object('product_id','$product_id','quantity',1,'unit_price',100)),null,null,null,'B19-SALE',current_date,'concurrency sale',true);
SQL
)"
sale_id="$(sed -n 's/.*"document_id": "\([^"]*\)".*/\1/p' <<<"$sale" | tail -n1)"
[[ -n "$sale_id" ]] || { echo "Could not create sale fixture: $sale" >&2; exit 1; }
tmp_dir="$(mktemp -d)"; trap 'rm -rf "$tmp_dir"' EXIT
pids=()
for i in 1 2; do
 (
  psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_post_inventory_document('$shop','sale_return','$location_id','B19-CONCURRENT-RETURN',jsonb_build_array(jsonb_build_object('product_id','$product_id','quantity',1,'unit_price',100)),null,'$sale_id','Concurrent duplicate return',null,current_date,'same idempotency payload',true);
SQL
 ) >"$tmp_dir/$i.log" 2>&1 &
 pids+=("$!")
done
for pid in "${pids[@]}"; do wait "$pid"; done
return_count="$(psql -X -Atq -c "select count(*) from public.duk_sales_returns where business_id='$shop' and idempotency_key='B19-CONCURRENT-RETURN'")"
event_count="$(psql -X -Atq -c "select count(*) from public.duk_sales_return_events where business_id='$shop' and event_type='sale_return_posted' and return_id=(select id from public.duk_sales_returns where business_id='$shop' and idempotency_key='B19-CONCURRENT-RETURN')")"
[[ "$return_count" == "1" && "$event_count" == "1" ]] || { echo "Concurrent return mismatch returns=$return_count events=$event_count" >&2; cat "$tmp_dir"/*.log >&2; exit 1; }
# Distinct idempotency keys must still serialize against the original sale quantity.
sale2="$(psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_post_inventory_document('$shop','sale','$location_id','B19-CONCURRENT-SALE-2',jsonb_build_array(jsonb_build_object('product_id','$product_id','quantity',1,'unit_price',100)),null,null,null,'B19-SALE-2',current_date,'distinct-key return guard',true);
SQL
)"
sale2_id="$(psql -X -Atq -c "select id from public.duk_sales where business_id='$shop' and idempotency_key='B19-CONCURRENT-SALE-2'")"
[[ -n "$sale2_id" ]] || { echo "Could not create second sale fixture: $sale2" >&2; exit 1; }
pids=()
for key in B19-DISTINCT-RETURN-A B19-DISTINCT-RETURN-B; do
 (psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_post_inventory_document('$shop','sale_return','$location_id','$key',jsonb_build_array(jsonb_build_object('product_id','$product_id','quantity',1,'unit_price',100)),null,'$sale2_id','Concurrent distinct-key return',null,current_date,'different idempotency keys',true);
SQL
 ) >"$tmp_dir/$key.log" 2>&1 &
 pids+=("$!")
done
for pid in "${pids[@]}"; do wait "$pid" || true; done
wait_ok=0
for key in B19-DISTINCT-RETURN-A B19-DISTINCT-RETURN-B; do
 if grep -q 'ERROR:' "$tmp_dir/$key.log"; then :; else wait_ok=$((wait_ok+1)); fi
done
distinct_count="$(psql -X -Atq -c "select count(*) from public.duk_sales_returns where business_id='$shop' and idempotency_key in ('B19-DISTINCT-RETURN-A','B19-DISTINCT-RETURN-B')")"
[[ "$wait_ok" == "1" && "$distinct_count" == "1" ]] || { echo "Distinct-key cumulative sales return guard failed: successes=$wait_ok rows=$distinct_count" >&2; cat "$tmp_dir"/*.log >&2; exit 1; }
echo "PASS: two concurrent retries of one sales-return idempotency key created one return and one immutable audit event."
