#!/usr/bin/env bash
set -euo pipefail

reader() {
  for _ in $(seq 1 12); do
    psql -At -v ON_ERROR_STOP=1 <<'SQL'
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
do $$
declare v record; v_returns numeric(14,2); v_net_sales numeric(14,2);
begin
 select s.* into v
 from public.duk_sale_reconciliation_summary s
 where s.business_id='22222222-2222-4222-8222-222222222222';
 if not found then raise exception 'owner summary missing during concurrent reads'; end if;
 select coalesce(sum(i.quantity*i.unit_price),0) into v_returns
 from public.duk_sales_returns r join public.duk_sales_return_items i
 on i.business_id=r.business_id and i.return_id=r.id
 where r.business_id='22222222-2222-4222-8222-222222222222';
 v_net_sales:=greatest(v.sale_amount-v_returns,0);
 if v.net_received <> v.payments_received-v.refunds_total then
  raise exception 'concurrent summary read returned inconsistent net received';
 end if;
 if v.sales_returns_total <> v_returns or v.net_sales <> v_net_sales then
  raise exception 'concurrent summary read returned inconsistent sales returns';
 end if;
 if v.outstanding_balance <> greatest(v_net_sales-v.payments_received+v.refunds_total,0) then
  raise exception 'concurrent summary read returned inconsistent outstanding balance';
 end if;
 if v.customer_credit <> greatest(v.payments_received-v.refunds_total-v_net_sales,0) then
  raise exception 'concurrent summary read returned inconsistent customer credit';
 end if;
end $$;
reset role;
SQL
  done
}
reader & first=$!
reader & second=$!
wait "$first"
wait "$second"
