#!/usr/bin/env bash
set -euo pipefail
customer_id="$(psql -v ON_ERROR_STOP=1 -At -c "select id from public.duk_customers where business_id='22222222-2222-4222-8222-222222222222' and display_name='Batch 30 Customer' limit 1")"
test -n "$customer_id"
for n in $(seq 1 8); do
 psql -v ON_ERROR_STOP=1 -At <<SQL &
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select public.duk_assign_sale_customer(
 '22222222-2222-4222-8222-222222222222',
 'b2500000-0000-4000-8000-000000000001',
 '$customer_id','batch30-assign-key-001',true
);
reset role;
SQL
done
wait
psql -v ON_ERROR_STOP=1 -At <<'SQL'
do $$
begin
 if (select count(*) from public.duk_sale_customer_events where idempotency_key='batch30-assign-key-001')<>1 then
  raise exception 'concurrent customer assignment must create exactly one audit event';
 end if;
end $$;
SQL
