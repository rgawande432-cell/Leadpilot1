#!/usr/bin/env bash
set -euo pipefail
# Create an isolated already-posted document fixture, then race duplicate audit delivery.
psql -v ON_ERROR_STOP=1 <<'SQL'
insert into public.duk_sales(id,business_id,location_id,idempotency_key,request_hash,subtotal,stock_transaction_id,created_by)
select 'b2400000-0000-4000-8000-000000000001',
 business_id,location_id,'B24-RACE-SALE-0001','bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',250,
 stock_transaction_id,created_by
from public.duk_sales where business_id='22222222-2222-4222-8222-222222222222'
 and idempotency_key='B24-SALE-0001'
on conflict(business_id,idempotency_key) do nothing;
insert into public.duk_sale_items(business_id,sale_id,product_id,line_no,quantity,unit_price)
select s.business_id,s.id,p.id,1,1,125
from public.duk_sales s join public.duk_products p on p.business_id=s.business_id and p.name='CI multi-line product B'
where s.business_id='22222222-2222-4222-8222-222222222222' and s.idempotency_key='B24-RACE-SALE-0001'
on conflict(business_id,sale_id,line_no) do nothing;
SQL
SQL="insert into public.duk_sale_events(business_id,sale_id,stock_transaction_id,event_type,actor_user_id)
 select business_id,id,stock_transaction_id,'sale_posted',created_by
 from public.duk_sales where business_id='22222222-2222-4222-8222-222222222222'
 and idempotency_key='B24-RACE-SALE-0001'
 on conflict(business_id,sale_id,event_type) do nothing;"
psql -v ON_ERROR_STOP=1 -c "$SQL" &
p1=$!
psql -v ON_ERROR_STOP=1 -c "$SQL" &
p2=$!
wait "$p1"
wait "$p2"
psql -v ON_ERROR_STOP=1 <<'SQL'
do $$
begin
 if (select count(*) from public.duk_sale_events where business_id='22222222-2222-4222-8222-222222222222'
  and sale_id='b2400000-0000-4000-8000-000000000001' and event_type='sale_posted') <> 1 then
  raise exception 'concurrent duplicate delivery produced duplicate sale audit events';
 end if;
 if (select count(*) from public.duk_sale_event_items where business_id='22222222-2222-4222-8222-222222222222'
  and sale_id='b2400000-0000-4000-8000-000000000001') <> 1 then
  raise exception 'concurrent duplicate audit event delivery produced missing or duplicate snapshots';
 end if;
end $$;
SQL
