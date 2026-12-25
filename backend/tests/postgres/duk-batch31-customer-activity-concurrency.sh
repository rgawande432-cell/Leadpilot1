#!/usr/bin/env bash
set -euo pipefail
customer_id="$(psql -q -v ON_ERROR_STOP=1 -At -c "insert into public.duk_customers(business_id,display_name,created_by) values ('22222222-2222-4222-8222-222222222222','Batch 31 Concurrent Timeline Customer','11111111-1111-4111-8111-111111111111') returning id")"
test -n "$customer_id"
for n in $(seq 1 8); do
 psql -v ON_ERROR_STOP=1 -At <<SQL &
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select public.duk_assign_sale_customer(
 '22222222-2222-4222-8222-222222222222',
 'b2500000-0000-4000-8000-000000000001',
 '$customer_id','batch31-timeline-link-001',true
);
reset role;
SQL
done
wait
psql -v ON_ERROR_STOP=1 -At <<SQL
do \$\$
begin
 if (select count(*) from public.duk_sale_customer_events where idempotency_key='batch31-timeline-link-001')<>1 then
  raise exception 'concurrent customer links must create exactly one immutable activity event';
 end if;
 if (select count(*) from public.duk_customer_account_activity
  where business_id='22222222-2222-4222-8222-222222222222'
  and customer_id='$customer_id' and event_type='customer_linked')<>1 then
  raise exception 'the committed concurrent customer link must appear exactly once in the activity timeline';
 end if;
end
\$\$;
SQL
