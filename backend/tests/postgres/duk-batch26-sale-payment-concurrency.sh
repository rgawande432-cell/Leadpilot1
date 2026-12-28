#!/usr/bin/env bash
set -euo pipefail
SALE_ID="$(psql -At -v ON_ERROR_STOP=1 -c "select id from public.duk_sales where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='B25-SALE-0001'")"
PAY="select public.duk_record_sale_payment('22222222-2222-4222-8222-222222222222','$SALE_ID',100,'cash','B26-RACE-PAY-0001','',true);"
run_payment() {
 local key="$1"
 psql -v ON_ERROR_STOP=1 <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select public.duk_record_sale_payment('22222222-2222-4222-8222-222222222222','$SALE_ID',100,'cash','$key','',true);
SQL
}
run_payment B26-RACE-PAY-A > /tmp/duk-b26-payment-a.log 2>&1 & p1=$!
run_payment B26-RACE-PAY-B > /tmp/duk-b26-payment-b.log 2>&1 & p2=$!
wait "$p1" || true
wait "$p2" || true
psql -v ON_ERROR_STOP=1 <<SQL
do \$\$
begin
 if (select count(*) from public.duk_sale_payment_events where business_id='22222222-2222-4222-8222-222222222222' and sale_id='$SALE_ID') <> 2 then
  raise exception 'concurrent overpayment race should leave the original plus exactly one accepted payment';
 end if;
 if (select coalesce(sum(amount),0) from public.duk_sale_payment_events where business_id='22222222-2222-4222-8222-222222222222' and sale_id='$SALE_ID') <> 150 then
  raise exception 'concurrent payment attempts overpaid or lost the payment';
 end if;
end
\$\$;
SQL
