#!/usr/bin/env bash
set -euo pipefail
shop='22222222-2222-4222-8222-222222222222'
product_id="$(psql -v ON_ERROR_STOP=1 -Atqc "select id from public.duk_products where business_id='$shop' and name='CI cement bag' limit 1")"
location_id="$(psql -v ON_ERROR_STOP=1 -Atqc "select id from public.duk_inventory_locations where business_id='$shop' and name='CI shop' limit 1")"
supplier_id="$(psql -v ON_ERROR_STOP=1 -Atqc "select id from public.duk_suppliers where business_id='$shop' and name='CI supplier' limit 1")"
[[ -n "$product_id" && -n "$location_id" && -n "$supplier_id" ]] || { echo "Batch 17 fixture records missing" >&2; exit 1; }
created="$(psql -X -v ON_ERROR_STOP=1 -Atqc "set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false); select public.duk_create_purchase_order('$shop','$supplier_id','$location_id','B17-CONCURRENT-PO',jsonb_build_array(jsonb_build_object('product_id','$product_id','quantity',2,'unit_cost',50)),current_date+3,'Batch 17 concurrent lifecycle test',true)")"
grep -q '"success": true' <<<"$created" || { echo "Batch 17 PO fixture creation failed: $created" >&2; exit 1; }
po_id="$(sed -n 's/.*"purchase_order_id": "\([^"]*\)".*/\1/p' <<<"$created" | tail -n1)"
[[ -n "$po_id" ]] || { echo "Could not extract Batch 17 PO ID: $created" >&2; exit 1; }
tmp_dir="$(mktemp -d)"; trap 'rm -rf "$tmp_dir"' EXIT
psql -X -v ON_ERROR_STOP=1 -Atqc "set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false); select public.duk_transition_purchase_order('$shop','$po_id','approve',true)" >"$tmp_dir/approve.log" 2>&1 &
approve_pid=$!
psql -X -v ON_ERROR_STOP=1 -Atqc "set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false); select public.duk_transition_purchase_order('$shop','$po_id','approve',true)" >"$tmp_dir/approve-retry.log" 2>&1 &
retry_pid=$!
approve_ok=0; retry_ok=0
wait "$approve_pid" && approve_ok=1 || true
wait "$retry_pid" && retry_ok=1 || true
if [[ "$approve_ok" -eq "$retry_ok" ]]; then
 echo "Expected exactly one duplicate PO approval to succeed" >&2
 cat "$tmp_dir/approve.log" "$tmp_dir/approve-retry.log" >&2
 exit 1
fi
event_count="$(psql -v ON_ERROR_STOP=1 -Atqc "select count(*) from public.duk_purchase_order_status_events where business_id='$shop' and purchase_order_id='$po_id'")"
final_status="$(psql -v ON_ERROR_STOP=1 -Atqc "select status from public.duk_purchase_orders where business_id='$shop' and id='$po_id'")"
if [[ "$event_count" != "2" || ( "$final_status" != "approved" && "$final_status" != "cancelled" ) ]]; then
 echo "PO lifecycle audit mismatch: events=$event_count status=$final_status" >&2
 exit 1
fi
echo "PASS: concurrent duplicate approve serialized; exactly one approval committed, final status=$final_status, and immutable audit has exactly two events."
