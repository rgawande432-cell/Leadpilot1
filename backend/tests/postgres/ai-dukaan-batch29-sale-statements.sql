-- Batch 29 per-sale statement integration; disposable PostgreSQL only.
\set ON_ERROR_STOP on
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
do $$
declare v record; v_count bigint;
begin
 select * into v from public.duk_sale_reconciliation_by_sale
 where business_id='22222222-2222-4222-8222-222222222222'
   and sale_id='b2500000-0000-4000-8000-000000000001';
 if not found then raise exception 'owner cannot read per-sale statement'; end if;
 if v.subtotal<>150 or v.payments_received<>50 or v.refunds_total<>20 then
  raise exception 'per-sale source amounts are incorrect';
 end if;
 if v.net_received<>30 or v.outstanding_balance<>120 or v.customer_credit<>0 then
  raise exception 'per-sale derived balances are incorrect';
 end if;
 select count(*) into v_count from public.duk_sale_reconciliation_by_sale
 where business_id='22222222-2222-4222-8222-222222222222';
 if v_count<1 then raise exception 'expected owner sale statements'; end if;
end $$;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
do $$
begin
 if exists(select 1 from public.duk_sale_reconciliation_by_sale
   where business_id='22222222-2222-4222-8222-222222222222') then
  raise exception 'foreign tenant can read per-sale statements';
 end if;
end $$;
reset role;
do $$
begin
 if (select is_updatable from information_schema.views
     where table_schema='public' and table_name='duk_sale_reconciliation_by_sale')<>'NO' then
  raise exception 'per-sale statement view must be read-only';
 end if;
end $$;
