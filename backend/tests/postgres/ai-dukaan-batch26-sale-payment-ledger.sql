-- Batch 26 sale payment ledger integration; disposable PostgreSQL only.
\set ON_ERROR_STOP on
reset role;
select id as sale_id from public.duk_sales
 where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='B25-SALE-0001' \gset
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
do $null_payment$
begin
 begin
  perform public.duk_record_sale_payment(
   '22222222-2222-4222-8222-222222222222',
   (select id from public.duk_sales where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='B25-SALE-0001'),
   1,null,'B26-NULL-METHOD-01','',true
  );
  raise exception 'NULL payment method unexpectedly succeeded';
 exception when sqlstate '22023' then null;
 end;
end $null_payment$;
select public.duk_record_sale_payment(
 '22222222-2222-4222-8222-222222222222', :'sale_id',50,'upi','B26-PAYMENT-0001','UPI-CI-26',true
) as first_payment \gset
select (:'first_payment'::jsonb->>'success')::boolean and
 (:'first_payment'::jsonb->>'duplicate')::boolean=false as first_saved \gset
\if :first_saved
\else
\echo 'first sale payment was not saved'
\quit 1
\endif
select public.duk_record_sale_payment(
 '22222222-2222-4222-8222-222222222222', :'sale_id',50,'upi','B26-PAYMENT-0001','UPI-CI-26',true
) as replay \gset
select (:'replay'::jsonb->>'duplicate')::boolean as replay_is_duplicate \gset
\if :replay_is_duplicate
\else
\echo 'identical payment replay was not idempotent'
\quit 1
\endif
select count(*)=1 as one_payment from public.duk_sale_payment_events
 where business_id='22222222-2222-4222-8222-222222222222' and sale_id=:'sale_id' \gset
\if :one_payment
\else
\echo 'payment replay created duplicate rows'
\quit 1
\endif
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
select count(*)=0 as tenant_isolated from public.duk_sale_payment_events
 where business_id='22222222-2222-4222-8222-222222222222' \gset
\if :tenant_isolated
\else
\echo 'foreign tenant can read sale payments'
\quit 1
\endif
do $$
begin
 begin
  insert into public.duk_sale_payment_events(business_id,sale_id,idempotency_key,request_hash,amount,payment_method)
  select business_id,id,'B26-FORGED-0001','dddddddddddddddddddddddddddddddd',1,'cash'
   from public.duk_sales where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='B25-SALE-0001';
  raise exception 'authenticated user inserted forged payment';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$
declare v_id uuid;
begin
 select id into v_id from public.duk_sale_payment_events
  where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='B26-PAYMENT-0001';
 begin update public.duk_sale_payment_events set amount=999 where id=v_id;
  raise exception 'payment event was editable';
 exception when sqlstate '55000' then null; end;
 begin delete from public.duk_sale_payment_events where id=v_id;
  raise exception 'payment event was deletable';
 exception when sqlstate '55000' then null; end;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
do $$
begin
 begin
  perform public.duk_record_sale_payment(
   '22222222-2222-4222-8222-222222222222',
   (select id from public.duk_sales where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='B25-SALE-0001'),
   200,'cash','B26-OVERPAY-0001','',true
  );
  raise exception 'overpayment was accepted';
 exception when sqlstate '22023' then null; end;
end $$;
reset role;
