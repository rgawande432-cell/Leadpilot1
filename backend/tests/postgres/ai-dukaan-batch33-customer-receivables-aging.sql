-- Batch 33 customer receivables aging security and correctness checks; disposable PostgreSQL only.
\set ON_ERROR_STOP on
do $$
begin
 if not exists(select 1 from information_schema.views where table_schema='public' and table_name='duk_customer_receivables_aging') then
  raise exception 'customer receivables aging view missing';
 end if;
 if not has_table_privilege('authenticated','public.duk_customer_receivables_aging','SELECT')
  or has_table_privilege('authenticated','public.duk_customer_receivables_aging','INSERT')
  or has_table_privilege('authenticated','public.duk_customer_receivables_aging','UPDATE')
  or has_table_privilege('authenticated','public.duk_customer_receivables_aging','DELETE')
  or has_table_privilege('anon','public.duk_customer_receivables_aging','SELECT') then
  raise exception 'aging view must be authenticated read-only';
 end if;
 if (select is_updatable from information_schema.views where table_schema='public' and table_name='duk_customer_receivables_aging')<>'NO' then
  raise exception 'aging view must not be updatable';
 end if;
 if exists(select 1 from public.duk_customer_receivables_aging where total_outstanding<=0
  or total_outstanding<>current_0_30+overdue_31_60+overdue_61_90+overdue_over_90) then
  raise exception 'aging buckets do not reconcile to outstanding total';
 end if;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
do $$ begin
 if exists(select 1 from public.duk_customer_receivables_aging where business_id<>'22222222-2222-4222-8222-222222222222') then
  raise exception 'owner received another tenant aging rows';
 end if;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
do $$ begin
 if exists(select 1 from public.duk_customer_receivables_aging where business_id='22222222-2222-4222-8222-222222222222') then
  raise exception 'foreign tenant can read customer aging';
 end if;
end $$;
reset role;
