#!/usr/bin/env bash
set -euo pipefail
business='22222222-2222-4222-8222-222222222222'
owner='11111111-1111-4111-8111-111111111111'
product="$(psql -X -Atq -c "insert into public.duk_products(business_id,name,base_unit) values ('$business','CI B21 concurrent adjustment','piece') returning id")"
location="$(psql -X -Atq -c "insert into public.duk_inventory_locations(business_id,name) values ('$business','CI B21 adjustment shop') returning id")"
supplier="$(psql -X -Atq -c "insert into public.duk_suppliers(business_id,name) values ('$business','CI B21 adjustment supplier') returning id")"
psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_post_inventory_document('$business','purchase','$location','ci-b21-concurrent-seed-0001',jsonb_build_array(jsonb_build_object('product_id','$product','quantity',8,'unit_cost',1)),'$supplier',null,null,null,current_date,'',true);
SQL
tmp="$(mktemp -d)";trap 'rm -rf "$tmp"' EXIT
run_one(){ psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_post_inventory_document('$business','adjustment','$location','ci-b21-concurrent-same-key',jsonb_build_array(jsonb_build_object('product_id','$product','quantity_delta',-2)),null,null,'Cycle count correction',null,current_date,'',true);
SQL
}
pids=()
for i in 1 2; do (run_one >"$tmp/$i.log" 2>&1) & pids+=("$!"); done
for pid in "${pids[@]}"; do wait "$pid"; done
docs="$(psql -X -Atq -c "select count(*) from public.duk_stock_adjustments where business_id='$business' and idempotency_key='ci-b21-concurrent-same-key'")"
events="$(psql -X -Atq -c "select count(*) from public.duk_stock_adjustment_events e join public.duk_stock_adjustments a on a.business_id=e.business_id and a.id=e.adjustment_id where a.business_id='$business' and a.idempotency_key='ci-b21-concurrent-same-key'")"
qty="$(psql -X -Atq -c "select quantity from public.duk_stock_balances where business_id='$business' and product_id='$product' and location_id='$location'")"
[[ "$docs" == "1" && "$events" == "1" && "$qty" == "6.000" ]] || { echo "Batch 21 idempotent adjustment audit mismatch: docs=$docs events=$events quantity=$qty" >&2; cat "$tmp"/*.log >&2; exit 1; }
echo "PASS: two concurrent identical adjustment retries produced one document, one immutable audit event and one stock movement."
