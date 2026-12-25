-- Batch 34 invoice-level collection worklist security and correctness checks; disposable PostgreSQL only.
\set ON_ERROR_STOP on
do $$
begin
 if not exists(select 1 from information_schema.views where table_schema='public' and table_name='duk_customer_collection_worklist') then
  raise exception 'customer collection worklist view missing';
 end if;
 if not has_table_privilege('authenticated','public.duk_customer_collection_worklist','SELECT')
  or has_table_privilege('authenticated','public.duk_customer_collection_worklist','INSERT')
  or has_table_privilege('authenticated','public.duk_customer_collection_worklist','UPDATE')
  or has_table_privilege('authenticated','public.duk_customer_collection_worklist','DELETE')
  or has_table_privilege('anon','public.duk_customer_collection_worklist','SELECT') then
  raise exception 'collection worklist must be authenticated read-only';
 end if;
 if (select is_updatable from information_schema.views where table_schema='public' and table_name='duk_customer_collection_worklist')<>'NO' then
  raise exception 'collection worklist must not be updatable';
 end if;
 if exists(select 1 from public.duk_customer_collection_worklist where outstanding_balance<=0
  or customer_id is null or sale_id is null or invoice_number is null
  or age_days<0
  or (aging_bucket='0-30' and age_days not between 0 and 30)
  or (aging_bucket='31-60' and age_days not between 31 and 60)
  or (aging_bucket='61-90' and age_days not between 61 and 90)
  or (aging_bucket='90+' and age_days<=90)) then
  raise exception 'collection worklist contains invalid invoice or aging values';
 end if;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
do $$ begin
 if exists(select 1 from public.duk_customer_collection_worklist where business_id<>'22222222-2222-4222-8222-222222222222') then
  raise exception 'owner received another tenant collection rows';
 end if;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
do $$ begin
 if exists(select 1 from public.duk_customer_collection_worklist where business_id='22222222-2222-4222-8222-222222222222') then
  raise exception 'foreign tenant can read customer collection worklist';
 end if;
end $$;
reset role;
