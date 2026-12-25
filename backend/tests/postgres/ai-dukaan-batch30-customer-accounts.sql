-- Batch 30 customer identity and consolidated statement integration; disposable PostgreSQL only.
\set ON_ERROR_STOP on
reset role;
insert into public.duk_customers(business_id,display_name,phone,created_by)
values('22222222-2222-4222-8222-222222222222','Batch 30 Customer','+919999000001','11111111-1111-4111-8111-111111111111')
returning id as batch30_customer_id \gset

select set_config('test.customer_id', :'batch30_customer_id', false);
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select public.duk_assign_sale_customer(
 '22222222-2222-4222-8222-222222222222','b2500000-0000-4000-8000-000000000001',
 :'batch30_customer_id','batch30-assign-key-001',true
);
do $$
declare v record;
begin
 select * into v from public.duk_customer_account_statement
 where business_id='22222222-2222-4222-8222-222222222222'
 and customer_id=current_setting('test.customer_id')::uuid;
 if not found then raise exception 'owner cannot read consolidated customer statement'; end if;
 if v.sale_count<>1 or v.invoiced_total<>150 or v.payments_received<>50 or v.refunds_total<>20
  or v.net_received<>30 or v.outstanding_balance<>120 then
  raise exception 'customer statement totals are incorrect';
 end if;
end $$;
reset role;

do $$
begin
 if exists(select 1 from public.duk_customers where business_id='22222222-2222-4222-8222-222222222222'
   and display_name='Batch 30 Customer' and created_by is null) then
  raise exception 'customer actor attribution missing';
 end if;
 if (select customer_id from public.duk_sales where id='b2500000-0000-4000-8000-000000000001')
   is null then raise exception 'sale customer link not persisted'; end if;
 if not exists(select 1 from public.duk_sale_customer_events where idempotency_key='batch30-assign-key-001') then
  raise exception 'customer assignment audit event missing'; end if;
 if (select is_updatable from information_schema.views where table_schema='public'
   and table_name='duk_customer_account_statement')<>'NO' then
  raise exception 'customer statement must be read-only'; end if;
end $$;

set role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
do $$
begin
 if exists(select 1 from public.duk_customers where business_id='22222222-2222-4222-8222-222222222222') then
  raise exception 'foreign tenant can read customer records'; end if;
 if exists(select 1 from public.duk_customer_account_statement where business_id='22222222-2222-4222-8222-222222222222') then
  raise exception 'foreign tenant can read customer statements'; end if;
end $$;
reset role;

do $$
begin
 if has_table_privilege('authenticated','public.duk_sale_customer_events','INSERT')
  or has_table_privilege('authenticated','public.duk_sale_customer_events','UPDATE')
  or has_table_privilege('authenticated','public.duk_sale_customer_events','DELETE') then
  raise exception 'authenticated users must not mutate customer assignment audit'; end if;
 if has_function_privilege('anon','public.duk_assign_sale_customer(uuid,uuid,uuid,text,boolean)','EXECUTE') then
  raise exception 'anonymous assignment RPC execution must be denied'; end if;
end $$;
