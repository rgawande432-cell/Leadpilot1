#!/usr/bin/env bash
set -euo pipefail
business='22222222-2222-4222-8222-222222222222'
owner='11111111-1111-4111-8111-111111111111'
product="$(psql -X -Atq -c "insert into public.duk_products(business_id,name,base_unit) values ('$business','CI B20 concurrent transfer','bag') returning id")"
source="$(psql -X -Atq -c "insert into public.duk_inventory_locations(business_id,name) values ('$business','CI B20 concurrent source') returning id")"
destination="$(psql -X -Atq -c "insert into public.duk_inventory_locations(business_id,name) values ('$business','CI B20 concurrent destination') returning id")"
supplier="$(psql -X -Atq -c "insert into public.duk_suppliers(business_id,name) values ('$business','CI B20 transfer supplier') returning id")"
psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_post_inventory_document('$business','purchase','$source','ci-b20-concurrent-seed-01',jsonb_build_array(jsonb_build_object('product_id','$product','quantity',5,'unit_cost',1)),'$supplier',null,null,null,current_date,'',true);
SQL
tmp="$(mktemp -d)";trap 'rm -rf "$tmp"' EXIT
run_one(){ psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_post_stock_transfer('$business','$source','$destination','ci-b20-concurrent-same-key',jsonb_build_array(jsonb_build_object('product_id','$product','quantity',2)),true);
SQL
}
pids=()
for i in 1 2; do (run_one >"$tmp/$i.log" 2>&1) & pids+=("$!"); done
for pid in "${pids[@]}"; do wait "$pid"; done
transfers="$(psql -X -Atq -c "select count(*) from public.duk_stock_transfers where business_id='$business' and idempotency_key='ci-b20-concurrent-same-key'")"
events="$(psql -X -Atq -c "select count(*) from public.duk_stock_transfer_events e join public.duk_stock_transfers t on t.business_id=e.business_id and t.id=e.transfer_id where t.business_id='$business' and t.idempotency_key='ci-b20-concurrent-same-key'")"
source_qty="$(psql -X -Atq -c "select quantity from public.duk_stock_balances where business_id='$business' and product_id='$product' and location_id='$source'")"
destination_qty="$(psql -X -Atq -c "select quantity from public.duk_stock_balances where business_id='$business' and product_id='$product' and location_id='$destination'")"
[[ "$transfers" == "1" && "$events" == "1" && "$source_qty" == "3.000" && "$destination_qty" == "2.000" ]] || { echo "Batch 20 idempotent transfer audit mismatch: transfers=$transfers events=$events source=$source_qty destination=$destination_qty" >&2; cat "$tmp"/*.log >&2; exit 1; }
echo "PASS: two concurrent identical transfer retries produced one transfer, one immutable audit event and one stock movement."
