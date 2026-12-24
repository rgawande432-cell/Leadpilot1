#!/usr/bin/env bash
set -euo pipefail
# Race two duplicate audit-event deliveries for an already-posted sale.
# The event uniqueness key and snapshot uniqueness key must serialize both callers.
SQL="insert into public.duk_sale_events(business_id,sale_id,stock_transaction_id,event_type,actor_user_id)
 select business_id,id,stock_transaction_id,'sale_posted',created_by
 from public.duk_sales where business_id='22222222-2222-4222-8222-222222222222'
 and idempotency_key='B24-SALE-0001'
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
 if (select count(*) from public.duk_sale_event_items
  where business_id='22222222-2222-4222-8222-222222222222'
  and sale_id=(select id from public.duk_sales where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='B24-SALE-0001')) <> 1 then
  raise exception 'concurrent duplicate audit event delivery produced missing or duplicate snapshots';
 end if;
end $$;
SQL
