#!/usr/bin/env bash
set -euo pipefail

shop='22222222-2222-4222-8222-222222222222'
product_id="$(psql -v ON_ERROR_STOP=1 -Atqc "insert into public.duk_products(business_id,name,sku,base_unit) values ('$shop','Batch 14 concurrent expiry lot','B14-CONCURRENCY-SKU','piece') returning id")"
location_id="$(psql -v ON_ERROR_STOP=1 -Atqc "insert into public.duk_inventory_locations(business_id,name,location_type) values ('$shop','Batch 14 concurrent expiry location','shop') returning id")"
tmp_dir="$(mktemp -d)"
trap 'rm -rf "$tmp_dir"' EXIT
pids=()

for i in $(seq 1 12); do
  psql -v ON_ERROR_STOP=1 -Atqc "
    set role authenticated;
    select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
    select public.duk_register_expiry_lot(
      '$shop','$product_id','$location_id','B14-CONCURRENT-LOT',7,'2027-12-31','concurrency retry',true
    );
  " >"$tmp_dir/$i.log" &
  pids+=("$!")
done

for pid in "${pids[@]}"; do wait "$pid"; done

count="$(psql -v ON_ERROR_STOP=1 -Atqc "select count(*) from public.duk_expiry_lots where business_id='$shop' and product_id='$product_id' and location_id='$location_id' and lot_code='B14-CONCURRENT-LOT'")"
if [[ "$count" != "1" ]]; then
  echo "Expected one expiry lot after 12 concurrent identical registrations; found $count" >&2
  cat "$tmp_dir"/*.log >&2
  exit 1
fi

duplicates="$(grep -h -o '"duplicate": true' "$tmp_dir"/*.log | wc -l | tr -d ' ')"
if [[ "$duplicates" -lt 1 ]]; then
  echo "Expected concurrent retries to return duplicate success for at least one caller" >&2
  cat "$tmp_dir"/*.log >&2
  exit 1
fi

echo "PASS: 12 concurrent identical registrations created one expiry lot; duplicate retries serialized safely."
