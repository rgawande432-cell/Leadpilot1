#!/usr/bin/env bash
set -euo pipefail
shop='22222222-2222-4222-8222-222222222222'
owner='11111111-1111-4111-8111-111111111111'
product="$(psql -X -Atq -c "insert into public.duk_products(business_id,name,sku,base_unit) values ('$shop','QC concurrent count','QC-COUNT-CONC','piece') returning id")"
location="$(psql -X -Atq -c "insert into public.duk_inventory_locations(business_id,name,location_type) values ('$shop','QC concurrent count location','shop') returning id")"
supplier="$(psql -X -Atq -c "insert into public.duk_suppliers(business_id,name) values ('$shop','QC concurrent count supplier') returning id")"
psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_post_inventory_document('$shop','purchase','$location','QC-CONC-SEED',jsonb_build_array(jsonb_build_object('product_id','$product','quantity',10,'unit_cost',1)),'$supplier',null,null,null,current_date,'count concurrency seed',true);
select public.duk_register_expiry_lot('$shop','$product','$location','QC-CONC-LOT',10,current_date+90,'count concurrency');
select public.duk_post_inventory_document('$shop','sale','$location','QC-CONC-SALE',jsonb_build_array(jsonb_build_object('product_id','$product','quantity',2,'unit_price',2)),null,null,null,null,current_date,'count concurrency sale',true);
SQL
sale="$(psql -X -Atq -c "select id from public.duk_sales where business_id='$shop' and idempotency_key='QC-CONC-SALE'")"
itemlot="$(psql -X -Atq -c "select x.id||'|'||a.id from public.duk_expiry_lots x join public.duk_expiry_lot_allocations a on a.business_id=x.business_id and a.lot_id=x.id where x.business_id='$shop' and x.lot_code='QC-CONC-LOT' and a.sale_id='$sale'")"
lot="$(printf '%s' "$itemlot" | cut -d '|' -f1)"; allocation="$(printf '%s' "$itemlot" | cut -d '|' -f2)"
psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_post_inventory_document('$shop','sale_return','$location','QC-CONC-RETURN',jsonb_build_array(jsonb_build_object('product_id','$product','quantity',1,'unit_price',2)),null,'$sale','quarantine return',null,current_date,'return',true);
SQL
return_id="$(psql -X -Atq -c "select id from public.duk_sales_returns where business_id='$shop' and idempotency_key='QC-CONC-RETURN'")"
return_item="$(psql -X -Atq -c "select id from public.duk_sales_return_items where business_id='$shop' and return_id='$return_id'")"
psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_dispose_sales_return_lot('$shop','$return_item','$allocation',1,'quarantine','count concurrency quarantine','QC-CONC-DISP',true);
SQL
disposition="$(psql -X -Atq -c "select id from public.duk_sales_return_lot_dispositions where business_id='$shop' and idempotency_key='QC-CONC-DISP'")"
tmp="$(mktemp -d)";trap 'rm -rf "$tmp"' EXIT
pids=""
for i in $(seq 1 12); do
 psql -X -v ON_ERROR_STOP=1 -Atq <<SQL >"$tmp/$i.log" 2>&1 &
set role authenticated;
select set_config('request.jwt.claim.sub','$owner',false);
select public.duk_post_stock_count_quarantine_aware('$shop','$location','$product',9,1,7.5,'$lot',8,'QC-CONC-COUNT-01',true);
SQL
 pids="$pids $!"
done
for pid in $pids; do wait "$pid"; done
gross="$(psql -X -Atq -c "select quantity from public.duk_stock_balances where business_id='$shop' and product_id='$product' and location_id='$location'")"
lot_qty="$(psql -X -Atq -c "select remaining_quantity from public.duk_expiry_lots where business_id='$shop' and id='$lot'")"
quarantine="$(psql -X -Atq -c "select remaining_quarantined_quantity from public.duk_return_quarantine_alerts where business_id='$shop' and disposition_id='$disposition'")"
operations="$(psql -X -Atq -c "select count(*) from public.duk_stock_count_operations where business_id='$shop' and idempotency_key='QC-CONC-COUNT-01'")"
transactions="$(psql -X -Atq -c "select count(*) from public.duk_stock_transactions where business_id='$shop' and idempotency_key='COUNT-QC-CONC-COUNT-01'")"
resolutions="$(psql -X -Atq -c "select count(*) from public.duk_sales_return_quarantine_resolutions where business_id='$shop' and disposition_id='$disposition'")"
[[ "$gross" == "8.500" || "$gross" == "8.5" ]] || { echo "Wrong gross balance after concurrent count: $gross"; exit 1; }
[[ "$lot_qty" == "7.500" || "$lot_qty" == "7.5" ]] || { echo "Wrong lot quantity after concurrent count: $lot_qty"; exit 1; }
[[ "$quarantine" == "1.000" || "$quarantine" == "1" ]] || { echo "Quarantine was released by count: $quarantine"; exit 1; }
[[ "$operations" == "1" && "$transactions" == "1" && "$resolutions" == "0" ]] || { echo "Count was not idempotent or quarantine history changed: operations=$operations transactions=$transactions resolutions=$resolutions"; exit 1; }
echo "PASS: concurrent identical lot counts posted once; gross 8.5 = saleable lot 7.5 + quarantine 1, with no resolution events."
