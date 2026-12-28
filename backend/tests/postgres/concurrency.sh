#!/usr/bin/env bash
set -euo pipefail

tmpdir="$(mktemp -d)"
trap 'rm -rf "$tmpdir"' EXIT

read -r purchase_id product_id location_id supplier_id < <(
  psql -X -At -F ' ' -c "
    select p.id, i.product_id, p.location_id, p.supplier_id
    from public.duk_purchases p
    join public.duk_purchase_items i
      on i.business_id=p.business_id and i.purchase_id=p.id
    where p.business_id='22222222-2222-4222-8222-222222222222'
      and p.idempotency_key='ci-purchase-0001'
    order by i.line_no
    limit 1"
)

if [[ -z "$purchase_id" || -z "$product_id" || -z "$location_id" || -z "$supplier_id" ]]; then
  echo "Missing deterministic CI purchase fixture" >&2
  exit 1
fi

run_return() {
  local key="$1" log="$2"
  psql -X -v ON_ERROR_STOP=1 -Atq >"$log" 2>&1 <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select public.duk_post_inventory_document(
 '22222222-2222-4222-8222-222222222222','purchase_return',
 '$location_id'::uuid,'$key',
 jsonb_build_array(jsonb_build_object('product_id','$product_id'::uuid,'quantity',4,'unit_cost',100)),
 null,'$purchase_id'::uuid,'concurrent return',null,current_date,'concurrency test',true
);
SQL
}

balance_before_returns="$(psql -X -At -c "select quantity from public.duk_stock_balances where business_id='22222222-2222-4222-8222-222222222222' and product_id='$product_id'::uuid and location_id='$location_id'::uuid")"
run_return ci-concurrent-return-a "$tmpdir/return-a.log" & pid_a=$!
run_return ci-concurrent-return-b "$tmpdir/return-b.log" & pid_b=$!
if wait "$pid_a"; then status_a=0; else status_a=$?; fi
if wait "$pid_b"; then status_b=0; else status_b=$?; fi

if ! { [[ "$status_a" -eq 0 && "$status_b" -ne 0 ]] || [[ "$status_a" -ne 0 && "$status_b" -eq 0 ]]; }; then
  echo "Expected exactly one of two competing purchase returns to succeed" >&2
  cat "$tmpdir/return-a.log" "$tmpdir/return-b.log" >&2
  exit 1
fi

returned="$(psql -X -At -c "select coalesce(sum(i.quantity),0) from public.duk_purchase_return_items i join public.duk_purchase_returns r on r.business_id=i.business_id and r.id=i.return_id where r.business_id='22222222-2222-4222-8222-222222222222' and r.purchase_id='$purchase_id'::uuid")"
balance="$(psql -X -At -c "select quantity from public.duk_stock_balances where business_id='22222222-2222-4222-8222-222222222222' and product_id='$product_id'::uuid and location_id='$location_id'::uuid")"
if [[ "$returned" != "8.000" && "$returned" != "8" ]]; then
  echo "Concurrent return cap invariant failed: returned=$returned" >&2
  exit 1
fi
balance_ok="$(psql -X -At -c "select $balance::numeric = ($balance_before_returns::numeric - 4)")"
if [[ "$balance_ok" != "t" ]]; then
  echo "Concurrent return stock invariant failed: before=$balance_before_returns after=$balance expected=before-4" >&2
  exit 1
fi

run_purchase() {
  local log="$1"
  psql -X -v ON_ERROR_STOP=1 -Atq >"$log" 2>&1 <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select public.duk_post_inventory_document(
 '22222222-2222-4222-8222-222222222222','purchase',
 '$location_id'::uuid,'ci-concurrent-purchase-001',
 jsonb_build_array(jsonb_build_object('product_id','$product_id'::uuid,'quantity',1,'unit_price',100)),
 '$supplier_id'::uuid,null,null,'CI-CONCURRENT-001',current_date,'concurrent idempotent posting',true
);
SQL
}

balance_before_idempotent_purchase="$(psql -X -At -c "select quantity from public.duk_stock_balances where business_id='22222222-2222-4222-8222-222222222222' and product_id='$product_id'::uuid and location_id='$location_id'::uuid")"
run_purchase "$tmpdir/purchase-a.log" & pid_a=$!
run_purchase "$tmpdir/purchase-b.log" & pid_b=$!
wait "$pid_a"
wait "$pid_b"

if ! grep -q '"duplicate": false' "$tmpdir/purchase-a.log" "$tmpdir/purchase-b.log" ||
   ! grep -q '"duplicate": true' "$tmpdir/purchase-a.log" "$tmpdir/purchase-b.log"; then
  echo "Concurrent idempotent posting did not produce one original and one duplicate" >&2
  cat "$tmpdir/purchase-a.log" "$tmpdir/purchase-b.log" >&2
  exit 1
fi

docs="$(psql -X -At -c "select count(*) from public.duk_purchases where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='ci-concurrent-purchase-001'")"
balance="$(psql -X -At -c "select quantity from public.duk_stock_balances where business_id='22222222-2222-4222-8222-222222222222' and product_id='$product_id'::uuid and location_id='$location_id'::uuid")"
balance_ok="$(psql -X -At -c "select $balance::numeric = ($balance_before_idempotent_purchase::numeric + 1)")"
if [[ "$docs" != "1" || "$balance_ok" != "t" ]]; then
  echo "Concurrent idempotency invariant failed: docs=$docs before=$balance_before_idempotent_purchase after=$balance" >&2
  exit 1
fi


# Competing sales must serialize on the stock-balance row: with 10 units available,
# two simultaneous sales of 7 may not both commit.
sales_product="$(psql -X -Atq -c "insert into public.duk_products(business_id,name,base_unit) values ('22222222-2222-4222-8222-222222222222','CI concurrent sale product','bag') returning id")"
sales_location="$(psql -X -Atq -c "insert into public.duk_inventory_locations(business_id,name) values ('22222222-2222-4222-8222-222222222222','CI concurrent sale location') returning id")"
psql -X -v ON_ERROR_STOP=1 -q -c "insert into public.duk_supplier_products(business_id,supplier_id,product_id,last_cost) values ('22222222-2222-4222-8222-222222222222','$supplier_id'::uuid,'$sales_product'::uuid,100)"
purchase_result="$(psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select public.duk_post_inventory_document(
 '22222222-2222-4222-8222-222222222222','purchase',
 '$sales_location'::uuid,'ci-concurrent-sales-seed',
 jsonb_build_array(jsonb_build_object('product_id','$sales_product'::uuid,'quantity',10,'unit_price',100)),
 '$supplier_id'::uuid,null,null,'CI-SALES-SEED',current_date,'concurrent sales seed',true
);
SQL
)"
if ! grep -q '"success": true' <<<"$purchase_result"; then
  echo "Could not seed stock for concurrent sales" >&2
  exit 1
fi

run_sale() {
  local key="$1" invoice="$2" log="$3"
  psql -X -v ON_ERROR_STOP=1 -Atq >"$log" 2>&1 <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select public.duk_post_inventory_document(
 '22222222-2222-4222-8222-222222222222','sale',
 '$sales_location'::uuid,'$key',
 jsonb_build_array(jsonb_build_object('product_id','$sales_product'::uuid,'quantity',7,'unit_price',150)),
 null,null,null,'$invoice',current_date,'concurrent sale stress',true
);
SQL
}
run_sale ci-concurrent-sale-a CI-SALE-A "$tmpdir/sale-a.log" & pid_a=$!
run_sale ci-concurrent-sale-b CI-SALE-B "$tmpdir/sale-b.log" & pid_b=$!
if wait "$pid_a"; then status_a=0; else status_a=$?; fi
if wait "$pid_b"; then status_b=0; else status_b=$?; fi
if ! { [[ "$status_a" -eq 0 && "$status_b" -ne 0 ]] || [[ "$status_a" -ne 0 && "$status_b" -eq 0 ]]; }; then
  echo "Expected exactly one of two competing 7-unit sales to succeed" >&2
  cat "$tmpdir/sale-a.log" "$tmpdir/sale-b.log" >&2
  exit 1
fi
sales_count="$(psql -X -At -c "select count(*) from public.duk_sales where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key in ('ci-concurrent-sale-a','ci-concurrent-sale-b')")"
sales_balance="$(psql -X -At -c "select quantity from public.duk_stock_balances where business_id='22222222-2222-4222-8222-222222222222' and product_id='$sales_product'::uuid and location_id='$sales_location'::uuid")"
if [[ "$sales_count" != "1" || "$sales_balance" != "3.000" && "$sales_balance" != "3" ]]; then
  echo "Concurrent sale invariant failed: documents=$sales_count balance=$sales_balance" >&2
  exit 1
fi


# Higher-contention stock serialization: 12 competing sales against 120 units.
# Exactly ten 11-unit sales can commit; two must fail without driving stock negative.
stress_product="$(psql -X -Atq -c "insert into public.duk_products(business_id,name,base_unit) values ('22222222-2222-4222-8222-222222222222','CI 12-way sales stress','bag') returning id")"
stress_location="$(psql -X -Atq -c "insert into public.duk_inventory_locations(business_id,name) values ('22222222-2222-4222-8222-222222222222','CI 12-way sales location') returning id")"
psql -X -v ON_ERROR_STOP=1 -q -c "insert into public.duk_supplier_products(business_id,supplier_id,product_id,last_cost) values ('22222222-2222-4222-8222-222222222222','$supplier_id'::uuid,'$stress_product'::uuid,100)"
seed_stress="$(psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select public.duk_post_inventory_document(
 '22222222-2222-4222-8222-222222222222','purchase',
 '$stress_location'::uuid,'ci-12way-sales-seed',
 jsonb_build_array(jsonb_build_object('product_id','$stress_product'::uuid,'quantity',120,'unit_price',100)),
 '$supplier_id'::uuid,null,null,'CI-12WAY-SEED',current_date,'12-way sales seed',true
);
SQL
)"
if ! grep -q '"success": true' <<<"$seed_stress"; then echo "12-way sales seed failed" >&2; exit 1; fi
run_stress_sale() {
  local n="$1"
  psql -X -v ON_ERROR_STOP=1 -Atq >"$tmpdir/12way-sale-$n.log" 2>&1 <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select public.duk_post_inventory_document(
 '22222222-2222-4222-8222-222222222222','sale',
 '$stress_location'::uuid,'ci-12way-sale-$n',
 jsonb_build_array(jsonb_build_object('product_id','$stress_product'::uuid,'quantity',11,'unit_price',150)),
 null,null,null,'CI-12WAY-$n',current_date,'12-way sale stress',true
);
SQL
}
pids=()
for n in $(seq 1 12); do ( run_stress_sale "$n" ) & pids+=("$!"); done
successes=0
failures=0
for pid in "${pids[@]}"; do
  if wait "$pid"; then successes=$((successes+1)); else failures=$((failures+1)); fi
done
stress_docs="$(psql -X -At -c "select count(*) from public.duk_sales where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key like 'ci-12way-sale-%'")"
stress_balance="$(psql -X -At -c "select quantity from public.duk_stock_balances where business_id='22222222-2222-4222-8222-222222222222' and product_id='$stress_product'::uuid and location_id='$stress_location'::uuid")"
stress_ledger="$(psql -X -At -c "select coalesce(sum(quantity_delta),0) from public.duk_stock_movements where business_id='22222222-2222-4222-8222-222222222222' and product_id='$stress_product'::uuid and location_id='$stress_location'::uuid")"
if [[ "$successes" != "10" || "$failures" != "2" || "$stress_docs" != "10" || ( "$stress_balance" != "10.000" && "$stress_balance" != "10" ) || ( "$stress_ledger" != "10.000" && "$stress_ledger" != "10" ) ]]; then
  echo "12-way sales invariant failed: success=$successes failure=$failures docs=$stress_docs balance=$stress_balance ledger=$stress_ledger" >&2
  exit 1
fi

# Twelve simultaneous supplier returns compete for a ten-unit purchase cap.
return_product="$(psql -X -Atq -c "insert into public.duk_products(business_id,name,base_unit) values ('22222222-2222-4222-8222-222222222222','CI 12-way return stress','bag') returning id")"
return_location="$(psql -X -Atq -c "insert into public.duk_inventory_locations(business_id,name) values ('22222222-2222-4222-8222-222222222222','CI 12-way return location') returning id")"
psql -X -v ON_ERROR_STOP=1 -q -c "insert into public.duk_supplier_products(business_id,supplier_id,product_id,last_cost) values ('22222222-2222-4222-8222-222222222222','$supplier_id'::uuid,'$return_product'::uuid,100)"
return_seed="$(psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select public.duk_post_inventory_document(
 '22222222-2222-4222-8222-222222222222','purchase',
 '$return_location'::uuid,'ci-12way-return-seed',
 jsonb_build_array(jsonb_build_object('product_id','$return_product'::uuid,'quantity',10,'unit_price',100)),
 '$supplier_id'::uuid,null,null,'CI-12WAY-RETURN-SEED',current_date,'12-way return seed',true
);
SQL
)"
return_purchase="$(psql -X -At -c "select id from public.duk_purchases where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='ci-12way-return-seed'")"
if [[ -z "$return_purchase" ]]; then echo "12-way return purchase id missing" >&2; exit 1; fi
run_stress_return() {
  local n="$1"
  psql -X -v ON_ERROR_STOP=1 -Atq >"$tmpdir/12way-return-$n.log" 2>&1 <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select public.duk_post_inventory_document(
 '22222222-2222-4222-8222-222222222222','purchase_return',
 '$return_location'::uuid,'ci-12way-return-$n',
 jsonb_build_array(jsonb_build_object('product_id','$return_product'::uuid,'quantity',1,'unit_cost',100)),
 null,'$return_purchase'::uuid,'12-way return stress',null,current_date,'12-way return',true
);
SQL
}
pids=()
for n in $(seq 1 12); do ( run_stress_return "$n" ) & pids+=("$!"); done
return_successes=0
return_failures=0
for pid in "${pids[@]}"; do
  if wait "$pid"; then return_successes=$((return_successes+1)); else return_failures=$((return_failures+1)); fi
done
return_docs="$(psql -X -At -c "select count(*) from public.duk_purchase_returns where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key like 'ci-12way-return-%'")"
return_balance="$(psql -X -At -c "select quantity from public.duk_stock_balances where business_id='22222222-2222-4222-8222-222222222222' and product_id='$return_product'::uuid and location_id='$return_location'::uuid")"
return_ledger="$(psql -X -At -c "select coalesce(sum(quantity_delta),0) from public.duk_stock_movements where business_id='22222222-2222-4222-8222-222222222222' and product_id='$return_product'::uuid and location_id='$return_location'::uuid")"
if [[ "$return_successes" != "10" || "$return_failures" != "2" || "$return_docs" != "10" || ( "$return_balance" != "0.000" && "$return_balance" != "0" ) || ( "$return_ledger" != "0.000" && "$return_ledger" != "0" ) ]]; then
  echo "12-way returns invariant failed: success=$return_successes failure=$return_failures docs=$return_docs balance=$return_balance ledger=$return_ledger" >&2
  exit 1
fi

# Concurrent expiry-lot registration must preserve the tenant/location/product/lot uniqueness invariant.
run_expiry_lot() {
  local log="$1"
  psql -X -v ON_ERROR_STOP=1 -Atq >"$log" 2>&1 <<SQL
insert into public.duk_expiry_lots(
 business_id,product_id,location_id,lot_code,received_quantity,remaining_quantity,expires_on
) values (
 '22222222-2222-4222-8222-222222222222','$product_id'::uuid,'$location_id'::uuid,
 'CI-CONCURRENT-EXPIRY-LOT',3,3,current_date+30
) on conflict (business_id,location_id,product_id,lot_code) do nothing;
SQL
}
run_expiry_lot "$tmpdir/expiry-a.log" & pid_a=$!
run_expiry_lot "$tmpdir/expiry-b.log" & pid_b=$!
wait "$pid_a"
wait "$pid_b"
expiry_lot_count="$(psql -X -At -c "select count(*) from public.duk_expiry_lots where business_id='22222222-2222-4222-8222-222222222222' and product_id='$product_id'::uuid and location_id='$location_id'::uuid and lot_code='CI-CONCURRENT-EXPIRY-LOT'")"
if [[ "$expiry_lot_count" != "1" ]]; then
  echo "Concurrent expiry-lot uniqueness invariant failed: rows=$expiry_lot_count" >&2
  cat "$tmpdir/expiry-a.log" "$tmpdir/expiry-b.log" >&2
  exit 1
fi


# Two simultaneous sales must serialize FEFO lot locks, deplete the earliest lot first,
# and reconcile lot consumption, posted sale lines, stock movements and balance.
fefo_product="$(psql -X -Atq -c "insert into public.duk_products(business_id,name,base_unit,cost_price) values ('22222222-2222-4222-8222-222222222222','CI concurrent FEFO product','bag',50) returning id")"
fefo_location="$(psql -X -Atq -c "insert into public.duk_inventory_locations(business_id,name) values ('22222222-2222-4222-8222-222222222222','CI concurrent FEFO location') returning id")"
psql -X -v ON_ERROR_STOP=1 -q -c "insert into public.duk_supplier_products(business_id,supplier_id,product_id,last_cost) values ('22222222-2222-4222-8222-222222222222','$supplier_id'::uuid,'$fefo_product'::uuid,50)"
fefo_seed="$(psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select public.duk_post_inventory_document(
 '22222222-2222-4222-8222-222222222222','purchase',
 '$fefo_location'::uuid,'ci-concurrent-fefo-seed',
 jsonb_build_array(jsonb_build_object('product_id','$fefo_product'::uuid,'quantity',20,'unit_price',50)),
 '$supplier_id'::uuid,null,null,'CI-FEFO-SEED',current_date,'concurrent FEFO seed',true
);
SQL
)"
if ! grep -q '"success": true' <<<"$fefo_seed"; then echo "Concurrent FEFO stock seed failed" >&2; exit 1; fi
psql -X -v ON_ERROR_STOP=1 -q -c "insert into public.duk_expiry_lots(business_id,product_id,location_id,lot_code,received_quantity,remaining_quantity,expires_on) values
 ('22222222-2222-4222-8222-222222222222','$fefo_product'::uuid,'$fefo_location'::uuid,'CI-FEFO-CONCURRENT-EARLY',10,10,current_date+5),
 ('22222222-2222-4222-8222-222222222222','$fefo_product'::uuid,'$fefo_location'::uuid,'CI-FEFO-CONCURRENT-LATE',10,10,current_date+20)"
run_fefo_sale() {
 local n="$1"
 psql -X -v ON_ERROR_STOP=1 -Atq >"$tmpdir/fefo-sale-$n.log" 2>&1 <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select public.duk_post_inventory_document(
 '22222222-2222-4222-8222-222222222222','sale',
 '$fefo_location'::uuid,'ci-concurrent-fefo-sale-$n',
 jsonb_build_array(jsonb_build_object('product_id','$fefo_product'::uuid,'quantity',8,'unit_price',75)),
 null,null,null,'CI-FEFO-SALE-$n',current_date,'concurrent FEFO sale',true
);
SQL
}
run_fefo_sale 1 & fefo_pid_a=$!
run_fefo_sale 2 & fefo_pid_b=$!
wait "$fefo_pid_a"
wait "$fefo_pid_b"
fefo_sales="$(psql -X -At -c "select coalesce(sum(i.quantity),0) from public.duk_sale_items i join public.duk_sales s on s.business_id=i.business_id and s.id=i.sale_id where s.business_id='22222222-2222-4222-8222-222222222222' and s.idempotency_key in ('ci-concurrent-fefo-sale-1','ci-concurrent-fefo-sale-2')")"
fefo_early="$(psql -X -At -c "select remaining_quantity from public.duk_expiry_lots where business_id='22222222-2222-4222-8222-222222222222' and product_id='$fefo_product'::uuid and location_id='$fefo_location'::uuid and lot_code='CI-FEFO-CONCURRENT-EARLY'")"
fefo_late="$(psql -X -At -c "select remaining_quantity from public.duk_expiry_lots where business_id='22222222-2222-4222-8222-222222222222' and product_id='$fefo_product'::uuid and location_id='$fefo_location'::uuid and lot_code='CI-FEFO-CONCURRENT-LATE'")"
fefo_balance="$(psql -X -At -c "select quantity from public.duk_stock_balances where business_id='22222222-2222-4222-8222-222222222222' and product_id='$fefo_product'::uuid and location_id='$fefo_location'::uuid")"
fefo_ledger="$(psql -X -At -c "select coalesce(sum(quantity_delta),0) from public.duk_stock_movements where business_id='22222222-2222-4222-8222-222222222222' and product_id='$fefo_product'::uuid and location_id='$fefo_location'::uuid")"
fefo_consumed="$(psql -X -At -c "select coalesce(sum(received_quantity-remaining_quantity),0) from public.duk_expiry_lots where business_id='22222222-2222-4222-8222-222222222222' and product_id='$fefo_product'::uuid and location_id='$fefo_location'::uuid")"
if [[ "$fefo_sales" != "16.000" && "$fefo_sales" != "16" ]] ||
   [[ "$fefo_early" != "0.000" && "$fefo_early" != "0" ]] ||
   [[ "$fefo_late" != "4.000" && "$fefo_late" != "4" ]] ||
   [[ "$fefo_balance" != "4.000" && "$fefo_balance" != "4" ]] ||
   [[ "$fefo_ledger" != "4.000" && "$fefo_ledger" != "4" ]] ||
   [[ "$fefo_consumed" != "16.000" && "$fefo_consumed" != "16" ]]; then
 echo "Concurrent FEFO reconciliation failed: sales=$fefo_sales early=$fefo_early late=$fefo_late balance=$fefo_balance ledger=$fefo_ledger consumed=$fefo_consumed" >&2
 cat "$tmpdir/fefo-sale-1.log" "$tmpdir/fefo-sale-2.log" >&2
 exit 1
fi

# Two competing receipts for the same PO line must serialize on the PO row.
# Each attempts to receive 6 of 10; exactly one may commit, and stock/PO totals must reconcile.
receipt_po="$(psql -X -v ON_ERROR_STOP=1 -Atq <<SQL
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
select public.duk_create_purchase_order(
 '22222222-2222-4222-8222-222222222222','$supplier_id'::uuid,'$location_id'::uuid,
 'ci-concurrent-receipt-po',jsonb_build_array(jsonb_build_object('product_id','$product_id'::uuid,'quantity',10,'unit_cost',100)),
 current_date+5,'concurrent receipt fixture',true
)->>'purchase_order_id';
SQL
)"
psql -X -v ON_ERROR_STOP=1 -q <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select public.duk_transition_purchase_order('22222222-2222-4222-8222-222222222222','$receipt_po'::uuid,'approve',true);
select public.duk_transition_purchase_order('22222222-2222-4222-8222-222222222222','$receipt_po'::uuid,'send',true);
SQL
receipt_item="$(psql -X -At -c "select id from public.duk_purchase_order_items where business_id='22222222-2222-4222-8222-222222222222' and purchase_order_id='$receipt_po'::uuid")"
run_receipt_race() {
 local n="$1"
 psql -X -v ON_ERROR_STOP=1 -Atq >"$tmpdir/receipt-$n.log" 2>&1 <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select public.duk_receive_purchase_order(
 '22222222-2222-4222-8222-222222222222','$receipt_po'::uuid,'ci-concurrent-rec-$n','CI-REC-$n',
 jsonb_build_array(jsonb_build_object('purchase_order_item_id','$receipt_item'::uuid,'quantity_received',6,'lot_code','CI-CONCURRENT-REC-'||'$n','expires_on',(current_date+90)::text)),
 current_date,'concurrent receipt race',true
);
SQL
}
run_receipt_race 1 & receipt_pid_a=$!
run_receipt_race 2 & receipt_pid_b=$!
if wait "$receipt_pid_a"; then receipt_status_a=0; else receipt_status_a=$?; fi
if wait "$receipt_pid_b"; then receipt_status_b=0; else receipt_status_b=$?; fi
if ! { [[ "$receipt_status_a" -eq 0 && "$receipt_status_b" -ne 0 ]] || [[ "$receipt_status_a" -ne 0 && "$receipt_status_b" -eq 0 ]]; }; then
 echo "Expected exactly one concurrent over-cap receipt to commit" >&2
 cat "$tmpdir/receipt-1.log" "$tmpdir/receipt-2.log" >&2
 exit 1
fi
receipt_received="$(psql -X -At -c "select received_quantity from public.duk_purchase_order_items where business_id='22222222-2222-4222-8222-222222222222' and id='$receipt_item'::uuid")"
receipt_stock="$(psql -X -At -c "select quantity from public.duk_stock_balances where business_id='22222222-2222-4222-8222-222222222222' and product_id='$product_id'::uuid and location_id='$location_id'::uuid")"
receipt_movements="$(psql -X -At -c "select coalesce(sum(quantity_delta),0) from public.duk_stock_movements where business_id='22222222-2222-4222-8222-222222222222' and product_id='$product_id'::uuid and location_id='$location_id'::uuid")"
receipt_count="$(psql -X -At -c "select count(*) from public.duk_purchase_order_receipts where business_id='22222222-2222-4222-8222-222222222222' and purchase_order_id='$receipt_po'::uuid")"
if [[ "$receipt_received" != "6.000" && "$receipt_received" != "6" ]] || [[ "$receipt_count" != "1" ]]; then
 echo "Concurrent PO receipt quantity/idempotency invariant failed: received=$receipt_received receipts=$receipt_count" >&2
 cat "$tmpdir/receipt-1.log" "$tmpdir/receipt-2.log" >&2
 exit 1
fi
if [[ "$receipt_stock" != "$receipt_movements" ]]; then
 echo "Concurrent PO receipt stock ledger/balance mismatch: balance=$receipt_stock ledger=$receipt_movements" >&2
 exit 1
fi

echo "PostgreSQL concurrency checks passed: baseline return/sale serialization, one duplicate posting, 12-way sales (10 accepted/2 rejected), 12-way purchase returns (10 accepted/2 rejected), and ledger/balance reconciliation."

