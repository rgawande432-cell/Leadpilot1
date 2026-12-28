-- Batch 31 customer account activity integration; disposable PostgreSQL only.
\set ON_ERROR_STOP on
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
do $$
declare v_invoice integer; v_payment integer; v_refund integer; v_link integer;
begin
 select count(*) into v_invoice from public.duk_customer_account_activity
  where business_id='22222222-2222-4222-8222-222222222222'
  and customer_id=(select id from public.duk_customers where business_id='22222222-2222-4222-8222-222222222222' and display_name='Batch 30 Customer' limit 1)
  and event_type='sale_invoice';
 select count(*) into v_payment from public.duk_customer_account_activity
  where business_id='22222222-2222-4222-8222-222222222222' and event_type='payment_received';
 select count(*) into v_refund from public.duk_customer_account_activity
  where business_id='22222222-2222-4222-8222-222222222222' and event_type='payment_refund';
 select count(*) into v_link from public.duk_customer_account_activity
  where business_id='22222222-2222-4222-8222-222222222222' and event_type='customer_linked';
 if v_invoice<>1 or v_payment<1 or v_refund<1 or v_link<1 then
  raise exception 'customer activity timeline is missing invoice/payment/refund/link events: %, %, %, %',v_invoice,v_payment,v_refund,v_link;
 end if;
 if exists(select 1 from public.duk_customer_account_activity where business_id='22222222-2222-4222-2222-222222222222' and customer_id is null) then
  raise exception 'activity timeline exposed events without a customer association';
 end if;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
do $$ begin
 if exists(select 1 from public.duk_customer_account_activity where business_id='22222222-2222-4222-2222-222222222222') then
  raise exception 'foreign tenant can read customer activity';
 end if;
end $$;
reset role;
do $$ begin
 if (select is_updatable from information_schema.views where table_schema='public' and table_name='duk_customer_account_activity')<>'NO' then
  raise exception 'customer activity view must be read-only';
 end if;
 if has_table_privilege('authenticated','public.duk_customer_account_activity','INSERT')
  or has_table_privilege('authenticated','public.duk_customer_account_activity','UPDATE')
  or has_table_privilege('authenticated','public.duk_customer_account_activity','DELETE')
  or has_table_privilege('anon','public.duk_customer_account_activity','SELECT') then
  raise exception 'customer activity view grants are too broad';
 end if;
end $$;
