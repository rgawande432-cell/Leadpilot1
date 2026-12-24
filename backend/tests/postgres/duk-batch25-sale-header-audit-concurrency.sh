#!/usr/bin/env bash
set -euo pipefail
# Race duplicate attempts to mark one sale posted; header capture must remain one row.
psql -v ON_ERROR_STOP=1 <<'SQL'
insert into public.duk_sales(id,business_id,location_id,idempotency_key,request_hash,invoice_number,document_date,subtotal,created_by)
select 'b2510000-0000-4000-8000-000000000001',business_id,location_id,'B25-RACE-SALE-0001',
 'cccccccccccccccccccccccccccccccc','B25-RACE-INV',current_date,75,created_by
from public.duk_sales where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='B25-SALE-0001'
on conflict(business_id,idempotency_key) do nothing;
SQL
SQL="update public.duk_sales set stock_transaction_id=(select stock_transaction_id from public.duk_sales
 where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='B25-SALE-0001')
 where business_id='22222222-2222-4222-8222-222222222222'
 and idempotency_key='B25-RACE-SALE-0001' and stock_transaction_id is null;"
psql -v ON_ERROR_STOP=1 -c "$SQL" & p1=$!
psql -v ON_ERROR_STOP=1 -c "$SQL" & p2=$!
wait "$p1"; wait "$p2"
psql -v ON_ERROR_STOP=1 <<'SQL'
do $$
begin
 if (select count(*) from public.duk_sale_event_headers where business_id='22222222-2222-4222-8222-222222222222'
  and sale_id='b2500000-0000-4000-8000-000000000001') <> 1 then
  raise exception 'concurrent sale-post attempts produced duplicate or missing header snapshots';
 end if;
end $$;
SQL
