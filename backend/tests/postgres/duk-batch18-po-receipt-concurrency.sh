#!/usr/bin/env bash
set -euo pipefail
shop='22222222-2222-4222-8222-222222222222'
owner='11111111-1111-4111-8111-111111111111'
product_id="$(psql -X -Atq -c "select id from public.duk_products where business_id='$shop' and name='CI cement bag' limit 1")"
location_id="$(psql -X -Atq -c "select id from public.duk_inventory_locations where business_id='$shop' and name='CI shop' limit 1")"
supplier_id="$(psql -X -Atq -c "select id from public.duk_suppliers where business_id='$shop' and name='CI supplier' limit 1")"
[[ -n "$product_id" && -n "$location_id" && -n "$supplier_id" ]] || { echo "Batch 18 fixture records missing" >&2; exit 1; }
created="$(psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_create_purchase_order('$shop','$supplier_id','$location_id','B18-CONCURRENT-PO',jsonb_build_array(jsonb_build_object('product_id','$product_id','quantity',3,'unit_cost',25)),current_date+3,'Batch 18 concurrent receipt',true);
SQL
)"
grep -q '"success": true' <<<"$created" || { echo "Batch 18 PO fixture creation failed: $created" >&2; exit 1; }
po_id="$(sed -n 's/.*"purchase_order_id": "\([^"]*\)".*/\1/p' <<<"$created" | tail -n1)"
[[ -n "$po_id" ]] || { echo "Could not extract PO ID: $created" >&2; exit 1; }
psql -X -v ON_ERROR_STOP=1 -Atq <<SQL >/dev/null
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_transition_purchase_order('$shop','$po_id','approve',true);
select public.duk_transition_purchase_order('$shop','$po_id','send',true);
SQL
line_id="$(psql -X -Atq -c "select id from public.duk_purchase_order_items where business_id='$shop' and purchase_order_id='$po_id'")"
before="$(psql -X -Atq -c "select coalesce(quantity,0) from public.duk_stock_balances where business_id='$shop' and product_id='$product_id' and location_id='$location_id'")"
tmp_dir="$(mktemp -d)"; trap 'rm -rf "$tmp_dir"' EXIT
pids=()
for i in 1 2; do
 (
  psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_receive_purchase_order(
 '$shop','$po_id','B18-CONCURRENT-RECEIPT','SUP-B18-CONCURRENT',
 jsonb_build_array(jsonb_build_object('purchase_order_item_id','$line_id','quantity_received',1,'lot_code','B18-CONCURRENT-LOT','expires_on',(current_date+90)::text)),
 current_date,'concurrent idempotent receipt',true
);
SQL
 ) >"$tmp_dir/$i.log" 2>&1 &
 pids+=("$!")
done
for pid in "${pids[@]}"; do wait "$pid"; done
receipt_count="$(psql -X -Atq -c "select count(*) from public.duk_purchase_order_receipts where business_id='$shop' and purchase_order_id='$po_id' and idempotency_key='B18-CONCURRENT-RECEIPT'")"
event_count="$(psql -X -Atq -c "select count(*) from public.duk_purchase_order_receipt_events where business_id='$shop' and purchase_order_id='$po_id' and event_type='receipt_posted'")"
purchase_count="$(psql -X -Atq -c "select count(*) from public.duk_purchases p join public.duk_purchase_order_receipts r on r.business_id=p.business_id and r.purchase_id=p.id where r.business_id='$shop' and r.purchase_order_id='$po_id' and r.idempotency_key='B18-CONCURRENT-RECEIPT'")"
received="$(psql -X -Atq -c "select received_quantity from public.duk_purchase_order_items where business_id='$shop' and purchase_order_id='$po_id' and id='$line_id'")"
after="$(psql -X -Atq -c "select coalesce(quantity,0) from public.duk_stock_balances where business_id='$shop' and product_id='$product_id' and location_id='$location_id'")"
delta="$(psql -X -Atq -c "select ($after::numeric-coalesce(nullif('$before','')::numeric,0))::numeric(14,3)")"
[[ "$receipt_count" == "1" && "$event_count" == "1" && "$purchase_count" == "1" && "$received" == "1.000" && "$delta" == "1.000" ]] || {
 echo "Concurrent receipt mismatch receipts=$receipt_count events=$event_count purchases=$purchase_count received=$received stock_delta=$delta" >&2
 cat "$tmp_dir"/*.log >&2
 exit 1
}
# Distinct idempotency keys must still serialize on the parent PO row. Two
# concurrent attempts to consume the same remaining quantity may not over-receive.
pids=()
for spec in "B18-DISTINCT-RECEIPT-A B18-DISTINCT-LOT-A" "B18-DISTINCT-RECEIPT-B B18-DISTINCT-LOT-B"; do
 read -r key lot <<<"$spec"
 (
  psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_receive_purchase_order(
 '$shop','$po_id','$key','SUP-$key',
 jsonb_build_array(jsonb_build_object('purchase_order_item_id','$line_id','quantity_received',2,'lot_code','$lot','expires_on',(current_date+90)::text)),
 current_date,'distinct-key concurrent over-receipt guard',true
);
SQL
 ) >"$tmp_dir/$key.log" 2>&1 &
 pids+=("$!")
done
distinct_ok=0
for pid in "${pids[@]}"; do
 if wait "$pid"; then distinct_ok=$((distinct_ok+1)); fi
done
receipt_count="$(psql -X -Atq -c "select count(*) from public.duk_purchase_order_receipts where business_id='$shop' and purchase_order_id='$po_id'")"
event_count="$(psql -X -Atq -c "select count(*) from public.duk_purchase_order_receipt_events where business_id='$shop' and purchase_order_id='$po_id' and event_type='receipt_posted'")"
purchase_count="$(psql -X -Atq -c "select count(*) from public.duk_purchases p join public.duk_purchase_order_receipts r on r.business_id=p.business_id and r.purchase_id=p.id where r.business_id='$shop' and r.purchase_order_id='$po_id'")"
received="$(psql -X -Atq -c "select received_quantity from public.duk_purchase_order_items where business_id='$shop' and purchase_order_id='$po_id' and id='$line_id'")"
after="$(psql -X -Atq -c "select coalesce(quantity,0) from public.duk_stock_balances where business_id='$shop' and product_id='$product_id' and location_id='$location_id'")"
delta="$(psql -X -Atq -c "select ($after::numeric-coalesce(nullif('$before','')::numeric,0))::numeric(14,3)")"
[[ "$distinct_ok" == "1" && "$receipt_count" == "2" && "$event_count" == "2" && "$purchase_count" == "2" && "$received" == "3.000" && "$delta" == "3.000" ]] || {
 echo "Distinct-key PO receipt mismatch successes=$distinct_ok receipts=$receipt_count events=$event_count purchases=$purchase_count received=$received stock_delta=$delta" >&2
 cat "$tmp_dir"/*.log >&2
 exit 1
}
echo "PASS: same-key retries posted once; distinct-key concurrent over-receipts serialized with exactly one accepted, preserving PO quantity, purchase ledger, audit events and stock."
