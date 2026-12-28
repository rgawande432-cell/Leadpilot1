#!/usr/bin/env bash
set -euo pipefail

business='22222222-2222-4222-8222-222222222222'
owner='11111111-1111-4111-8111-111111111111'
product="$(psql -X -Atq -c "insert into public.duk_products(business_id,name,base_unit) values ('$business','CI B21 reverse-direction transfer','bag') returning id")"
location_a="$(psql -X -Atq -c "insert into public.duk_inventory_locations(business_id,name) values ('$business','CI B21 transfer location A') returning id")"
location_b="$(psql -X -Atq -c "insert into public.duk_inventory_locations(business_id,name) values ('$business','CI B21 transfer location B') returning id")"
supplier="$(psql -X -Atq -c "insert into public.duk_suppliers(business_id,name) values ('$business','CI B21 transfer supplier') returning id")"

seed="$(psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_post_inventory_document('$business','purchase','$location_a','ci-b21-seed-a-0001',jsonb_build_array(jsonb_build_object('product_id','$product','quantity',10,'unit_cost',1)),'$supplier',null,null,null,current_date,'reverse transfer seed A',true);
select public.duk_post_inventory_document('$business','purchase','$location_b','ci-b21-seed-b-0001',jsonb_build_array(jsonb_build_object('product_id','$product','quantity',10,'unit_cost',1)),'$supplier',null,null,null,current_date,'reverse transfer seed B',true);
SQL
)"
[[ "$(grep -o '"success": true' <<<"$seed" | wc -l | tr -d ' ')" == "2" ]] || { echo "Batch 21 stock seeding failed: $seed" >&2; exit 1; }

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
run_transfer() {
  local direction="$1" source="$2" destination="$3"
  psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_post_stock_transfer('$business','$source','$destination','ci-b21-reverse-$direction',jsonb_build_array(jsonb_build_object('product_id','$product','quantity',4)),true);
SQL
}
(run_transfer a-to-b "$location_a" "$location_b" >"$tmp/a-to-b.log" 2>&1) & pid_ab=$!
(run_transfer b-to-a "$location_b" "$location_a" >"$tmp/b-to-a.log" 2>&1) & pid_ba=$!
wait "$pid_ab" || { cat "$tmp"/*.log >&2; exit 1; }
wait "$pid_ba" || { cat "$tmp"/*.log >&2; exit 1; }

transfer_count="$(psql -X -Atq -c "select count(*) from public.duk_stock_transfers where business_id='$business' and idempotency_key in ('ci-b21-reverse-a-to-b','ci-b21-reverse-b-to-a')")"
event_count="$(psql -X -Atq -c "select count(*) from public.duk_stock_transfer_events e join public.duk_stock_transfers t on t.business_id=e.business_id and t.id=e.transfer_id where t.business_id='$business' and t.idempotency_key in ('ci-b21-reverse-a-to-b','ci-b21-reverse-b-to-a')")"
item_count="$(psql -X -Atq -c "select count(*) from public.duk_stock_transfer_items i join public.duk_stock_transfers t on t.business_id=i.business_id and t.id=i.transfer_id where t.business_id='$business' and t.idempotency_key in ('ci-b21-reverse-a-to-b','ci-b21-reverse-b-to-a')")"
movement_count="$(psql -X -Atq -c "select count(*) from public.duk_stock_movements where business_id='$business' and product_id='$product' and transaction_id in (select source_transaction_id from public.duk_stock_transfers where business_id='$business' and idempotency_key in ('ci-b21-reverse-a-to-b','ci-b21-reverse-b-to-a') union all select destination_transaction_id from public.duk_stock_transfers where business_id='$business' and idempotency_key in ('ci-b21-reverse-a-to-b','ci-b21-reverse-b-to-a'))")"
balance_a="$(psql -X -Atq -c "select quantity from public.duk_stock_balances where business_id='$business' and product_id='$product' and location_id='$location_a'")"
balance_b="$(psql -X -Atq -c "select quantity from public.duk_stock_balances where business_id='$business' and product_id='$product' and location_id='$location_b'")"
total_balance="$(psql -X -Atq -c "select coalesce(sum(quantity),0) from public.duk_stock_balances where business_id='$business' and product_id='$product' and location_id in ('$location_a','$location_b')")"
transfer_net="$(psql -X -Atq -c "select coalesce(sum(m.quantity_delta),0) from public.duk_stock_movements m where m.business_id='$business' and m.product_id='$product' and m.transaction_id in (select source_transaction_id from public.duk_stock_transfers where business_id='$business' and idempotency_key in ('ci-b21-reverse-a-to-b','ci-b21-reverse-b-to-a') union all select destination_transaction_id from public.duk_stock_transfers where business_id='$business' and idempotency_key in ('ci-b21-reverse-a-to-b','ci-b21-reverse-b-to-a'))")"

[[ "$transfer_count" == "2" && "$event_count" == "2" && "$item_count" == "2" && "$movement_count" == "4" && "$balance_a" == "10.000" && "$balance_b" == "10.000" && "$total_balance" == "20.000" && "$transfer_net" == "0.000" ]] || {
  echo "Batch 21 reverse-transfer invariant failed: transfers=$transfer_count events=$event_count items=$item_count movements=$movement_count A=$balance_a B=$balance_b total=$total_balance transfer_net=$transfer_net" >&2
  cat "$tmp"/*.log >&2
  exit 1
}
echo "PASS: simultaneous A-to-B and B-to-A transfers both completed without deadlock; balances and paired immutable ledger movements remained conserved."
