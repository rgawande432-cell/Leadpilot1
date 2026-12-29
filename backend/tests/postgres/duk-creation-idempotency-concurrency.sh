#!/usr/bin/env bash
set -euo pipefail

owner="11111111-1111-4111-8111-111111111111"
business="22222222-2222-4222-8222-222222222222"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

run_twice() {
  local sql="$1"
  local i
  local pids=()
  for i in 1 2; do
    (
      # Hold both sessions until every worker is ready, then release them together.
      while [[ ! -e "$tmp/go" ]]; do sleep 0.01; done
      psql -X -v ON_ERROR_STOP=1 -c "set role authenticated; select set_config('request.jwt.claim.sub','${owner}',false); ${sql}" >"$tmp/${i}.out"
    ) &
    pids+=("$!")
  done
  touch "$tmp/go"
  for pid in "${pids[@]}"; do wait "$pid"; done
}

key="$(cat /proc/sys/kernel/random/uuid)"
location="CI parallel location ${key}"
run_twice "select public.duk_create_inventory_location('${business}',jsonb_build_object('name','${location}','location_type','warehouse'),'${key}',true);"
count="$(psql -X -Atqc "select count(*) from public.duk_inventory_locations where business_id='${business}' and name='${location}';")"
[[ "$count" == "1" ]] || { echo "parallel location requests created ${count} rows"; exit 1; }

key="$(cat /proc/sys/kernel/random/uuid)"
customer="CI parallel customer ${key}"
run_twice "select public.duk_create_customer('${business}',jsonb_build_object('display_name','${customer}','phone','','email',''),'${key}',true);"
count="$(psql -X -Atqc "select count(*) from public.duk_customers where business_id='${business}' and display_name='${customer}';")"
[[ "$count" == "1" ]] || { echo "parallel customer requests created ${count} rows"; exit 1; }

key="$(cat /proc/sys/kernel/random/uuid)"
sku="CI-PARALLEL-${key//-/}"
product="CI parallel product ${key}"
run_twice "select public.duk_import_catalogue('${business}',jsonb_build_array(jsonb_build_object('name','${product}','sku','${sku}','base_unit','piece','selling_price',10,'cost_price',5,'reorder_level',2)),'${key}',true);"
count="$(psql -X -Atqc "select count(*) from public.duk_products where business_id='${business}' and sku='${sku}';")"
[[ "$count" == "1" ]] || { echo "parallel catalogue requests created ${count} rows"; exit 1; }

echo "PASS: concurrent duplicate location, customer and catalogue requests each created exactly one row."
