#!/usr/bin/env bash
set -euo pipefail
business='22222222-2222-4222-8222-222222222222'
owner='11111111-1111-4111-8111-111111111111'
product="$(psql -X -Atq -c "insert into public.duk_products(business_id,name,base_unit,reorder_level) values ('$business','CI B22 concurrent rice','kg',5) returning id")"
location="$(psql -X -Atq -c "insert into public.duk_inventory_locations(business_id,name) values ('$business','CI B22 concurrent shop') returning id")"
psql -X -v ON_ERROR_STOP=1 -Atq -c "insert into public.duk_stock_balances(business_id,product_id,location_id,quantity) values ('$business','$product','$location',3)"
run_one(){ psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_acknowledge_low_stock_alert('$business','$product','$location','Concurrent reorder acknowledgement');
SQL
}
tmp="$(mktemp -d)";trap 'rm -rf "$tmp"' EXIT
pids=()
for i in 1 2; do (run_one >"$tmp/$i.log" 2>&1) & pids+=("$!"); done
for pid in "${pids[@]}"; do wait "$pid"; done
count="$(psql -X -Atq -c "select count(*) from public.duk_low_stock_acknowledgements where business_id='$business' and product_id='$product' and location_id='$location' and available_quantity=3 and alert_threshold=5")"
[[ "$count" == "1" ]] || { echo "Batch 22 duplicate acknowledgement mismatch: count=$count" >&2; cat "$tmp"/*.log >&2; exit 1; }
echo "PASS: two concurrent owner acknowledgements for one low-stock snapshot create exactly one immutable acknowledgement."
