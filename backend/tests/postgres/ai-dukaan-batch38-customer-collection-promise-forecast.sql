-- Batch 38: daily collection forecast read-only grants, arithmetic and tenant/RLS checks.
\set ON_ERROR_STOP on
do $$
begin
 if not exists(select 1 from information_schema.views where table_schema='public' and table_name='duk_customer_collection_promise_forecast') then
  raise exception 'promise forecast view missing';
 end if;
 if not has_table_privilege('authenticated','public.duk_customer_collection_promise_forecast','SELECT')
  or has_table_privilege('anon','public.duk_customer_collection_promise_forecast','SELECT')
  or has_table_privilege('authenticated','public.duk_customer_collection_promise_forecast','INSERT')
  or has_table_privilege('authenticated','public.duk_customer_collection_promise_forecast','UPDATE')
  or has_table_privilege('authenticated','public.duk_customer_collection_promise_forecast','DELETE') then
  raise exception 'promise forecast grants are not read-only';
 end if;
 if not exists(select 1 from pg_class where oid='public.duk_customer_collection_promise_forecast'::regclass
  and coalesce((select option_value::boolean from pg_options_to_table(reloptions) where option_name='security_invoker'),false)) then
  raise exception 'promise forecast must use security_invoker';
 end if;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
do $$
begin
 if not exists(select 1 from public.duk_customer_collection_promise_forecast
  where business_id='22222222-2222-4222-8222-222222222222'
   and promise_status='upcoming' and promise_count=1 and expected_collection_amount=30) then
  raise exception 'owner daily forecast amount/count did not reconcile';
 end if;
 if exists(select 1 from public.duk_customer_collection_promise_forecast
  where business_id<>'22222222-2222-4222-8222-222222222222') then
  raise exception 'owner can see another tenant forecast';
 end if;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
do $$ begin
 if exists(select 1 from public.duk_customer_collection_promise_forecast
  where business_id='22222222-2222-4222-8222-222222222222') then
  raise exception 'foreign tenant can read promise forecast';
 end if;
end $$;
reset role;
