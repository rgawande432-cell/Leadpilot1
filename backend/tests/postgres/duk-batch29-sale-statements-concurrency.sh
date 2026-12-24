#!/usr/bin/env bash
set -euo pipefail
read_statements() {
 for _ in $(seq 1 15); do
  psql -v ON_ERROR_STOP=1 -At <<'SQL'
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
do $$
declare v record;
begin
 select * into v from public.duk_sale_reconciliation_by_sale
 where business_id='22222222-2222-4222-8222-222222222222'
   and sale_id='b2500000-0000-4000-8000-000000000001';
 if not found then raise exception 'statement missing during concurrent read'; end if;
 if v.net_received<>v.payments_received-v.refunds_total then raise exception 'net amount inconsistent'; end if;
 if v.outstanding_balance<>greatest(v.subtotal-v.payments_received+v.refunds_total,0) then raise exception 'outstanding inconsistent'; end if;
end $$;
reset role;
SQL
 done
}
read_statements & a=$!
read_statements & b=$!
wait "$a"
wait "$b"
