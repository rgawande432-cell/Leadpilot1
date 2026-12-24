#!/usr/bin/env bash
set -euo pipefail
shop='22222222-2222-4222-8222-222222222222'
owner='11111111-1111-4111-8111-111111111111'
product_id="$(psql -X -Atq -c "select id from public.duk_products where business_id='$shop' and name='CI cement bag' limit 1")"
location_id="$(psql -X -Atq -c "select id from public.duk_inventory_locations where business_id='$shop' and name='CI shop' limit 1")"
[[ -n "$product_id" && -n "$location_id" ]] || { echo "Batch 23 fixture records missing" >&2; exit 1; }
tmp_dir="$(mktemp -d)"; trap 'rm -rf "$tmp_dir"' EXIT
pids=()
for i in 1 2; do
 (
  psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_post_inventory_document('$shop','sale','$location_id','B23-CONCURRENT-SALE',jsonb_build_array(jsonb_build_object('product_id','$product_id','quantity',1,'unit_price',100)),null,null,null,'B23-CONCURRENT-INVOICE',current_date,'concurrent sale',true);
SQL
 ) >"$tmp_dir/$i.log" 2>&1 &
 pids+=("$!")
done
for pid in "${pids[@]}"; do wait "$pid"; done
sale_id="$(psql -X -Atq -c "select id from public.duk_sales where business_id='$shop' and idempotency_key='B23-CONCURRENT-SALE'")"
[[ -n "$sale_id" ]] || { echo "Concurrent sale posting did not create a sale" >&2; cat "$tmp_dir"/*.log >&2; exit 1; }
event_count="$(psql -X -Atq -c "select count(*) from public.duk_sale_events where business_id='$shop' and sale_id='$sale_id' and event_type='sale_posted'")"
[[ "$event_count" == "1" ]] || { echo "Expected one audit event; got $event_count" >&2; exit 1; }
echo "PASS: posted sale produced exactly one immutable audit event ($sale_id)."
