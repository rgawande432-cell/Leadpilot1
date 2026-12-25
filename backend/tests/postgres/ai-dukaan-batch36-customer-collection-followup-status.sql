-- Batch 36: collection promise status view tenant/RLS and status assertions; disposable PostgreSQL only.
\set ON_ERROR_STOP on
do $$
begin
 if not exists(select 1 from information_schema.views where table_schema='public' and table_name='duk_customer_collection_followup_status') then
  raise exception 'collection follow-up status view missing';
 end if;
 if not has_table_privilege('authenticated','public.duk_customer_collection_followup_status','SELECT')
  or has_table_privilege('anon','public.duk_customer_collection_followup_status','SELECT')
  or has_table_privilege('authenticated','public.duk_customer_collection_followup_status','INSERT')
  or has_table_privilege('authenticated','public.duk_customer_collection_followup_status','UPDATE')
  or has_table_privilege('authenticated','public.duk_customer_collection_followup_status','DELETE') then
  raise exception 'follow-up status view grants are not read-only';
 end if;
 if not exists(select 1 from pg_class where oid='public.duk_customer_collection_followup_status'::regclass
  and coalesce((select option_value::boolean from pg_options_to_table(reloptions) where option_name='security_invoker'),false)) then
  raise exception 'follow-up status view must use security_invoker';
 end if;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
do $$
begin
 if not exists(select 1 from public.duk_customer_collection_followup_status
  where business_id='22222222-2222-4222-8222-222222222222'
   and sale_id='b2500000-0000-4000-8000-000000000001'
   and promised_date=current_date+7 and promised_amount=30
   and promise_status='upcoming' and outstanding_balance>0) then
  raise exception 'owner promise status or invoice balance was not projected correctly';
 end if;
 if exists(select 1 from public.duk_customer_collection_followup_status
  where business_id<>'22222222-2222-4222-8222-222222222222') then
  raise exception 'owner received another tenant promise status rows';
 end if;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
do $$ begin
 if exists(select 1 from public.duk_customer_collection_followup_status
  where business_id='22222222-2222-4222-8222-222222222222') then
  raise exception 'foreign tenant can read promise status';
 end if;
end $$;
reset role;
