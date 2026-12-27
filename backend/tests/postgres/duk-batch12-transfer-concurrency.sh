#!/usr/bin/env bash
set -euo pipefail

tmpdir="$(mktemp -d)"
trap 'rm -rf "$tmpdir"' EXIT
business_id="22222222-2222-4222-8222-222222222222"
product_id="$(psql -X -Atq -c "insert into public.duk_products(business_id,name,base_unit) values ('$business_id','CI batch12 concurrent transfer','bag') returning id")"
source_id="$(psql -X -Atq -c "insert into public.duk_inventory_locations(business_id,name) values ('$business_id','CI batch12 transfer source') returning id")"
destination_id="$(psql -X -Atq -c "insert into public.duk_inventory_locations(business_id,name) values ('$business_id','CI batch12 transfer destination') returning id")"

supplier_id="$(psql -X -Atq -c "insert into public.duk_suppliers(business_id,name) values ('$business_id','CI batch12 transfer supplier') returning id")"
seed="$(psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select public.duk_post_inventory_document(
 '$business_id'::uuid,'purchase','$source_id'::uuid,'ci-b12-transfer-seed-0001',
 jsonb_build_array(jsonb_build_object('product_id','$product_id'::uuid,'quantity',10,'unit_cost',1)),
 '$supplier_id'::uuid,null,null,null,current_date,'',true
);
SQL
)"
if ! grep -q '"success": true' <<<"$seed"; then
  echo "Batch 12 transfer stock seed failed" >&2
  exit 1
fi

run_transfer() {
  local n="$1"
  psql -X -v ON_ERROR_STOP=1 -Atq >"$tmpdir/transfer-$n.log" 2>&1 <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select public.duk_post_stock_transfer(
 '$business_id'::uuid,'$source_id'::uuid,'$destination_id'::uuid,
 'ci-b12-transfer-$n',
 jsonb_build_array(jsonb_build_object('product_id','$product_id'::uuid,'quantity',1)),true
);
SQL
}

pids=()
for n in $(seq 1 12); do (run_transfer "$n") & pids+=("$!"); done
successes=0
failures=0
for pid in "${pids[@]}"; do
  if wait "$pid"; then successes=$((successes+1)); else failures=$((failures+1)); fi
done

transfer_count="$(psql -X -Atq -c "select count(*) from public.duk_stock_transfers where business_id='$business_id' and idempotency_key like 'ci-b12-transfer-%'")"
source_balance="$(psql -X -Atq -c "select quantity from public.duk_stock_balances where business_id='$business_id' and product_id='$product_id'::uuid and location_id='$source_id'::uuid")"
destination_balance="$(psql -X -Atq -c "select quantity from public.duk_stock_balances where business_id='$business_id' and product_id='$product_id'::uuid and location_id='$destination_id'::uuid")"
ledger_net="$(psql -X -Atq -c "select coalesce(sum(quantity_delta),0) from public.duk_stock_movements where business_id='$business_id' and product_id='$product_id'::uuid and location_id in ('$source_id'::uuid,'$destination_id'::uuid)")"
paired_net="$(psql -X -Atq -c "select coalesce(sum(quantity_delta),0) from public.duk_stock_movements where business_id='$business_id' and product_id='$product_id'::uuid and transaction_id in (select source_transaction_id from public.duk_stock_transfers where business_id='$business_id' and idempotency_key like 'ci-b12-transfer-%' union all select destination_transaction_id from public.duk_stock_transfers where business_id='$business_id' and idempotency_key like 'ci-b12-transfer-%')")"

if [[ "$successes" != "10" || "$failures" != "2" || "$transfer_count" != "10" ||
      "$source_balance" != "0.000" && "$source_balance" != "0" ||
      "$destination_balance" != "10.000" && "$destination_balance" != "10" ||
      "$ledger_net" != "10.000" && "$ledger_net" != "10" || "$paired_net" != "0.000" && "$paired_net" != "0" ]]; then
  echo "Batch 12 transfer concurrency invariant failed: success=$successes failure=$failures rows=$transfer_count source=$source_balance destination=$destination_balance ledger_net=$ledger_net paired_transfer_net=$paired_net" >&2
  cat "$tmpdir"/*.log >&2
  exit 1
fi
echo "Batch 12 atomic transfer concurrency passed: $successes accepted, $failures safely rejected; source=$source_balance destination=$destination_balance; opening stock + paired ledger net=$ledger_net; paired transfer net=$paired_net"
