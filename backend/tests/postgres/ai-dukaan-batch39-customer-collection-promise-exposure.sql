-- Batch 39: customer promise exposure grants, deduplicated balances and tenant isolation.
\set ON_ERROR_STOP on
do $$
begin
 if not exists(select 1 from information_schema.views where table_schema='public' and table_name='duk_customer_collection_promise_exposure') then raise exception 'promise exposure view missing'; end if;
 if not has_table_privilege('authenticated','public.duk_customer_collection_promise_exposure','SELECT')
  or has_table_privilege('anon','public.duk_customer_collection_promise_exposure','SELECT')
  or has_table_privilege('authenticated','public.duk_customer_collection_promise_exposure','INSERT')
  or has_table_privilege('authenticated','public.duk_customer_collection_promise_exposure','UPDATE')
  or has_table_privilege('authenticated','public.duk_customer_collection_promise_exposure','DELETE') then raise exception 'promise exposure grants are not read-only'; end if;
 if not exists(select 1 from pg_class where oid='public.duk_customer_collection_promise_exposure'::regclass
  and coalesce((select option_value::boolean from pg_options_to_table(reloptions) where option_name='security_invoker'),false)) then raise exception 'promise exposure must use security_invoker'; end if;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
do $$
begin
 if not exists(select 1 from public.duk_customer_collection_promise_exposure
  where business_id='22222222-2222-4222-8222-222222222222'
   and customer_id='customer-ci-30' and promise_count=1 and overdue_promises=0
   and promised_amount=30 and outstanding_balance=105 and open_invoice_count=1) then
  raise exception 'owner customer promise exposure did not reconcile';
 end if;
 if exists(select 1 from public.duk_customer_collection_promise_exposure where business_id<>'22222222-2222-4222-8222-222222222222') then raise exception 'owner sees foreign tenant exposure'; end if;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
do $$ begin
 if exists(select 1 from public.duk_customer_collection_promise_exposure where business_id='22222222-2222-4222-8222-222222222222') then raise exception 'foreign tenant can read customer promise exposure'; end if;
end $$;
reset role;
