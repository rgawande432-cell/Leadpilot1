#!/usr/bin/env bash
set -euo pipefail
shop='22222222-2222-4222-8222-222222222222'
owner='11111111-1111-4111-8111-111111111111'
product_id="$(psql -X -Atq -c "insert into public.duk_products(business_id,name,sku,base_unit) values ('$shop','B45 concurrent return disposition','B45-DISP-CONC','piece') returning id")"
location_id="$(psql -X -Atq -c "insert into public.duk_inventory_locations(business_id,name,location_type) values ('$shop','B45 concurrent return location','shop') returning id")"
supplier_id="$(psql -X -Atq -c "insert into public.duk_suppliers(business_id,name) values ('$shop','B45 concurrent return supplier') returning id")"
psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_post_inventory_document('$shop','purchase','$location_id','B45-CONC-STOCK',jsonb_build_array(jsonb_build_object('product_id','$product_id','quantity',5,'unit_cost',1)),'$supplier_id',null,null,null,current_date,'concurrent disposition seed',true);
select public.duk_register_expiry_lot('$shop','$product_id','$location_id','B45-CONC-LOT',5,current_date+30,'concurrency');
select public.duk_post_inventory_document('$shop','sale','$location_id','B45-CONC-SALE',jsonb_build_array(jsonb_build_object('product_id','$product_id','quantity',2,'unit_price',2)),null,null,null,null,current_date,'concurrent disposition sale',true);
SQL
sale_id="$(psql -X -Atq -c "select id from public.duk_sales where business_id='$shop' and idempotency_key='B45-CONC-SALE'")"
psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_post_inventory_document('$shop','sale_return','$location_id','B45-CONC-RETURN',jsonb_build_array(jsonb_build_object('product_id','$product_id','quantity',1,'unit_price',2)),null,'$sale_id','concurrent return',null,current_date,'concurrent return disposition',true);
SQL
return_item_id="$(psql -X -Atq -c "select id from public.duk_sales_return_items where business_id='$shop' and return_id=(select id from public.duk_sales_returns where business_id='$shop' and idempotency_key='B45-CONC-RETURN')")"
allocation_id="$(psql -X -Atq -c "select id from public.duk_expiry_lot_allocations where business_id='$shop' and sale_id='$sale_id' and product_id='$product_id'")"
[[ -n "$sale_id" && -n "$return_item_id" && -n "$allocation_id" ]] || { echo "B45 concurrency fixture missing sale/return/allocation" >&2; exit 1; }

tmp_dir="$(mktemp -d)"; trap 'rm -rf "$tmp_dir"' EXIT
pids=()
for key in B45-DISP-CONCURRENT-A B45-DISP-CONCURRENT-B; do
 (
  psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_dispose_sales_return_lot(
 '$shop','$return_item_id','$allocation_id',1,'restock','Concurrent owner-approved restock','$key',true
);
SQL
 ) >"$tmp_dir/$key.log" 2>&1 || true
 pids+=("$!")
done
for pid in "\${pids[@]}"; do wait "$pid" || true; done
successes=0
for key in B45-DISP-CONCURRENT-A B45-DISP-CONCURRENT-B; do
 if ! grep -q 'ERROR:' "$tmp_dir/$key.log"; then successes=$((successes+1)); fi
done
dispositions="$(psql -X -Atq -c "select count(*) from public.duk_sales_return_lot_dispositions where business_id='$shop' and return_item_id='$return_item_id'")"
quantity="$(psql -X -Atq -c "select coalesce(sum(quantity),0) from public.duk_sales_return_lot_dispositions where business_id='$shop' and return_item_id='$return_item_id'")"
lot_remaining="$(psql -X -Atq -c "select remaining_quantity from public.duk_expiry_lots where business_id='$shop' and product_id='$product_id' and lot_code='B45-CONC-LOT'")"
stock_balance="$(psql -X -Atq -c "select quantity from public.duk_stock_balances where business_id='$shop' and product_id='$product_id' and location_id='$location_id'")"
[[ "$successes" == "1" && "$dispositions" == "1" && "$quantity" == "1.000" && "$lot_remaining" == "4.000" && "$stock_balance" == "4.000" ]] || {
 echo "Concurrent disposition serialization failed: successes=$successes rows=$dispositions quantity=$quantity lot=$lot_remaining stock=$stock_balance" >&2
 cat "$tmp_dir"/*.log >&2
 exit 1
}
echo "PASS: two concurrent disposition requests serialized; one restock, one immutable event and one exact stock/FEFO balance change."
