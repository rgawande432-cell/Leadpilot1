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
if [[ "$balance" != "1.000" && "$balance" != "1" ]]; then
  echo "Concurrent return stock invariant failed: balance=$balance" >&2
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
if [[ "$docs" != "1" || "$balance" != "2.000" && "$balance" != "2" ]]; then
  echo "Concurrent idempotency invariant failed: docs=$docs balance=$balance" >&2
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

echo "PostgreSQL concurrency checks passed: one return accepted, one rejected; one competing sale accepted, one rejected; duplicate posting applied once."
