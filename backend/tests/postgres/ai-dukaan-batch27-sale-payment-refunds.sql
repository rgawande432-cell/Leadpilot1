-- Batch 27 payment refund integration; disposable PostgreSQL only.
\set ON_ERROR_STOP on
reset role;
select id as payment_id from public.duk_sale_payment_events
 where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='B26-PAYMENT-0001' \gset
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select public.duk_record_sale_payment_refund(
 '22222222-2222-4222-8222-222222222222', :'payment_id',20,'Customer returned one item','B27-REFUND-0001','REFUND-CI-27',true
) as first_refund \gset
select (:'first_refund'::jsonb->>'success')::boolean and
 (:'first_refund'::jsonb->>'duplicate')::boolean=false as first_saved \gset
\if :first_saved
\else
\echo 'first refund was not saved'
\quit 1
\endif
select public.duk_record_sale_payment_refund(
 '22222222-2222-4222-8222-222222222222', :'payment_id',20,'Customer returned one item','B27-REFUND-0001','REFUND-CI-27',true
) as replay \gset
select (:'replay'::jsonb->>'duplicate')::boolean as replay_is_duplicate \gset
\if :replay_is_duplicate
\else
\echo 'identical refund replay was not idempotent'
\quit 1
\endif
select count(*)=1 as one_refund from public.duk_sale_payment_refund_events
 where business_id='22222222-2222-4222-8222-222222222222' and payment_id=:'payment_id' \gset
\if :one_refund
\else
\echo 'refund replay created duplicate rows'
\quit 1
\endif
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
select count(*)=0 as tenant_isolated from public.duk_sale_payment_refund_events
 where business_id='22222222-2222-4222-8222-222222222222' \gset
\if :tenant_isolated
\else
\echo 'foreign tenant can read payment refunds'
\quit 1
\endif
do $$
begin
 begin
  insert into public.duk_sale_payment_refund_events(business_id,payment_id,sale_id,idempotency_key,request_hash,amount,reason)
  select business_id,id,sale_id,'B27-FORGED-0001','dddddddddddddddddddddddddddddddd',1,'forged refund'
   from public.duk_sale_payment_events where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='B26-PAYMENT-0001';
  raise exception 'authenticated user inserted forged refund';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$
declare v_id uuid;
begin
 select id into v_id from public.duk_sale_payment_refund_events
  where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='B27-REFUND-0001';
 begin update public.duk_sale_payment_refund_events set amount=999 where id=v_id;
  raise exception 'refund event was editable';
 exception when sqlstate '55000' then null; end;
 begin delete from public.duk_sale_payment_refund_events where id=v_id;
  raise exception 'refund event was deletable';
 exception when sqlstate '55000' then null; end;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
do $$
declare v_payment uuid;
begin
 select id into v_payment from public.duk_sale_payment_events
  where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='B26-PAYMENT-0001';
 begin
  perform public.duk_record_sale_payment_refund(
   '22222222-2222-4222-8222-222222222222',v_payment,40,'Excess refund attempt','B27-OVER-REFUND-01','',true
  );
  raise exception 'refund exceeding unrefunded payment was accepted';
 exception when sqlstate '22023' then null; end;
end $$;
reset role;
