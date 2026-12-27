#!/usr/bin/env bash
set -euo pipefail
PAYMENT_ID="$(psql -At -v ON_ERROR_STOP=1 -c "select id from public.duk_sale_payment_events where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='B26-PAYMENT-0001'")"
run_refund() {
 local key="$1"
 psql -v ON_ERROR_STOP=1 <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select public.duk_record_sale_payment_refund('22222222-2222-4222-8222-222222222222','$PAYMENT_ID',20,'Concurrent refund validation','$key','',true);
SQL
}
run_refund B27-RACE-REFUND-A > /tmp/duk-b27-refund-a.log 2>&1 & p1=$!
run_refund B27-RACE-REFUND-B > /tmp/duk-b27-refund-b.log 2>&1 & p2=$!
wait "$p1" || true
wait "$p2" || true
psql -v ON_ERROR_STOP=1 <<SQL
do \$\$
begin
 if (select count(*) from public.duk_sale_payment_refund_events where business_id='22222222-2222-4222-8222-222222222222' and payment_id='$PAYMENT_ID') <> 2 then
  raise exception 'concurrent refund attempts should leave initial refund plus exactly one accepted concurrent refund';
 end if;
 if (select coalesce(sum(amount),0) from public.duk_sale_payment_refund_events where business_id='22222222-2222-4222-8222-222222222222' and payment_id='$PAYMENT_ID') <> 40 then
  raise exception 'concurrent refund attempts exceeded the original payment amount';
 end if;
end
\$\$;
SQL
