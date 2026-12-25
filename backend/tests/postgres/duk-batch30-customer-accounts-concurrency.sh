#!/usr/bin/env bash
set -euo pipefail
psql -v ON_ERROR_STOP=1 <<'SQL'
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
do $$
declare v_id uuid;
begin
 select id into v_id from public.duk_customers
 where business_id='22222222-2222-4222-8222-222222222222' and display_name='Batch 30 Customer';
 if v_id is null then raise exception 'Batch 30 customer fixture missing'; end if;
 perform public.duk_assign_sale_customer(
  '22222222-2222-4222-8222-222222222222','b2500000-0000-4000-8000-000000000001',
  v_id,'batch30-assign-key-001',true
 );
end $$;
reset role;
SQL
