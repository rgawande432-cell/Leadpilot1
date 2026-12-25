#!/usr/bin/env bash
set -euo pipefail
for n in $(seq 1 8); do
 psql -v ON_ERROR_STOP=1 -At <<SQL &
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select public.duk_record_sale_payment(
 '22222222-2222-4222-8222-222222222222',
 'b2500000-0000-4000-8000-000000000001',1,'cash',
 'batch31-timeline-payment-$n','batch31 concurrent activity',true
);
reset role;
SQL
done
wait
psql -v ON_ERROR_STOP=1 -At <<'SQL'
do $$
begin
 if (select count(*) from public.duk_customer_account_activity
  where business_id='22222222-2222-4222-8222-222222222222'
  and sale_id='b2500000-0000-4000-8000-000000000001'
  and event_type='payment_received' and details like '%batch31 concurrent activity%')<>8 then
  raise exception 'concurrent payment writes must all appear exactly once in customer activity';
 end if;
end $$;
SQL
