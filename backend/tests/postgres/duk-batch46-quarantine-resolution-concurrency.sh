#!/usr/bin/env bash
set -euo pipefail
shop='22222222-2222-4222-8222-222222222222'
owner='11111111-1111-4111-8111-111111111111'
product_id="$(psql -X -Atq -c "insert into public.duk_products(business_id,name,sku,base_unit,reorder_level) values ('$shop','B46 quarantine concurrency','B46-QUAR-CONC','piece',5) returning id")"
location_id="$(psql -X -Atq -c "insert into public.duk_inventory_locations(business_id,name,location_type) values ('$shop','B46 quarantine location','shop') returning id")"
supplier_id="$(psql -X -Atq -c "insert into public.duk_suppliers(business_id,name) values ('$shop','B46 quarantine supplier') returning id")"
psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_post_inventory_document('$shop','purchase','$location_id','B46-Q-STOCK',jsonb_build_array(jsonb_build_object('product_id','$product_id','quantity',2,'unit_cost',1)),'$supplier_id',null,null,null,current_date,'quarantine concurrency seed',true);
select public.duk_register_expiry_lot('$shop','$product_id','$location_id','B46-Q-LOT',2,current_date+30,'quarantine concurrency');
select public.duk_post_inventory_document('$shop','sale','$location_id','B46-Q-SALE',jsonb_build_array(jsonb_build_object('product_id','$product_id','quantity',1,'unit_price',2)),null,null,null,null,current_date,'quarantine concurrency sale',true);
SQL
sale_id="$(psql -X -Atq -c "select id from public.duk_sales where business_id='$shop' and idempotency_key='B46-Q-SALE'")"
psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_post_inventory_document('$shop','sale_return','$location_id','B46-Q-RETURN',jsonb_build_array(jsonb_build_object('product_id','$product_id','quantity',1,'unit_price',2)),null,'$sale_id','quarantine concurrency return',null,current_date,'return for quarantine',true);
SQL
return_item_id="$(psql -X -Atq -c "select id from public.duk_sales_return_items where business_id='$shop' and return_id=(select id from public.duk_sales_returns where business_id='$shop' and idempotency_key='B46-Q-RETURN')")"
allocation_id="$(psql -X -Atq -c "select id from public.duk_expiry_lot_allocations where business_id='$shop' and sale_id='$sale_id' and product_id='$product_id'")"
psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_dispose_sales_return_lot('$shop','$return_item_id','$allocation_id',1,'quarantine','owner quarantined pending inspection','B46-Q-DISP-KEY',true);
SQL
disposition_id="$(psql -X -Atq -c "select id from public.duk_sales_return_lot_dispositions where business_id='$shop' and idempotency_key='B46-Q-DISP-KEY'")"
[[ -n "$disposition_id" ]] || { echo "B46 quarantine fixture missing disposition" >&2; exit 1; }
before_low="$(psql -X -Atq -c "select available_quantity::text||'|'||quarantined_quantity::text from public.duk_low_stock_alerts where business_id='$shop' and product_id='$product_id' and location_id='$location_id'")"
before_reorder="$(psql -X -Atq -c "select available_quantity::text||'|'||quarantined_quantity::text from public.duk_reorder_recommendations where business_id='$shop' and product_id='$product_id' and location_id='$location_id'")"
before_alert="$(psql -X -Atq -c "select remaining_quarantined_quantity::text||'|'||review_status from public.duk_return_quarantine_alerts where business_id='$shop' and disposition_id='$disposition_id'")"
[[ "$before_low" == "1.000|1.000" && "$before_reorder" == "1.000|1.000" && "$before_alert" == "1.000|expiry_risk" ]] || {
 echo "Quarantine was counted as saleable stock or missing from owner alert queue: low=$before_low reorder=$before_reorder alert=$before_alert" >&2
 exit 1
}
tmp_dir="$(mktemp -d)"; trap 'rm -rf "$tmp_dir"' EXIT
pids=()
for key in B46-RESOLVE-CONCURRENT-A B46-RESOLVE-CONCURRENT-B; do
 (
  psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_resolve_sales_return_quarantine('$shop','$disposition_id',1,'release','Concurrent owner-reviewed release','$key',true);
SQL
 ) >"$tmp_dir/$key.log" 2>&1 &
 pids+=("$!")
done
for pid in "${pids[@]}"; do wait "$pid" || true; done
successes=0
for key in B46-RESOLVE-CONCURRENT-A B46-RESOLVE-CONCURRENT-B; do
 if ! grep -q 'ERROR:' "$tmp_dir/$key.log"; then successes=$((successes+1)); fi
done
events="$(psql -X -Atq -c "select count(*) from public.duk_sales_return_quarantine_resolutions where business_id='$shop' and disposition_id='$disposition_id'")"
quantity="$(psql -X -Atq -c "select coalesce(sum(quantity),0) from public.duk_sales_return_quarantine_resolutions where business_id='$shop' and disposition_id='$disposition_id'")"
lot_remaining="$(psql -X -Atq -c "select remaining_quantity from public.duk_expiry_lots where business_id='$shop' and product_id='$product_id' and lot_code='B46-Q-LOT'")"
stock_balance="$(psql -X -Atq -c "select quantity from public.duk_stock_balances where business_id='$shop' and product_id='$product_id' and location_id='$location_id'")"
[[ "$successes" == "1" && "$events" == "1" && "$quantity" == "1.000" && "$lot_remaining" == "2.000" && "$stock_balance" == "2.000" ]] || {
 echo "Concurrent quarantine resolution failed: successes=$successes events=$events quantity=$quantity lot=$lot_remaining stock=$stock_balance" >&2
 cat "$tmp_dir"/*.log >&2
 exit 1
}
after_low="$(psql -X -Atq -c "select available_quantity::text||'|'||quarantined_quantity::text from public.duk_low_stock_alerts where business_id='$shop' and product_id='$product_id' and location_id='$location_id'")"
after_reorder="$(psql -X -Atq -c "select available_quantity::text||'|'||quarantined_quantity::text from public.duk_reorder_recommendations where business_id='$shop' and product_id='$product_id' and location_id='$location_id'")"
after_alerts="$(psql -X -Atq -c "select count(*) from public.duk_return_quarantine_alerts where business_id='$shop' and disposition_id='$disposition_id'")"
[[ "$after_low" == "2.000|0.000" && "$after_reorder" == "2.000|0.000" && "$after_alerts" == "0" ]] || {
 echo "Released quarantine was not reconciled into saleable/FEFO availability: low=$after_low reorder=$after_reorder alerts=$after_alerts" >&2
 exit 1
}
echo "PASS: competing quarantine releases serialized; one append-only resolution and one exact FEFO/stock balance restoration."
