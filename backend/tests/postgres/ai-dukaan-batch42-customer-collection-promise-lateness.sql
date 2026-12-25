-- Batch 42: promise lateness view privileges, aggregation and tenant isolation.
\set ON_ERROR_STOP on
do $$ begin
 if not exists(select 1 from information_schema.views where table_schema='public' and table_name='duk_customer_collection_promise_lateness') then raise exception 'promise lateness view missing'; end if;
 if not has_table_privilege('authenticated','public.duk_customer_collection_promise_lateness','SELECT') or has_table_privilege('anon','public.duk_customer_collection_promise_lateness','SELECT') or has_table_privilege('authenticated','public.duk_customer_collection_promise_lateness','INSERT') or has_table_privilege('authenticated','public.duk_customer_collection_promise_lateness','UPDATE') or has_table_privilege('authenticated','public.duk_customer_collection_promise_lateness','DELETE') then raise exception 'promise lateness grants are not read-only'; end if;
 if not exists(select 1 from pg_class where oid='public.duk_customer_collection_promise_lateness'::regclass and coalesce((select option_value::boolean from pg_options_to_table(reloptions) where option_name='security_invoker'),false)) then raise exception 'promise lateness view must use security_invoker'; end if;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
do $$ declare source_count integer; view_count integer; begin
 select count(*)::integer into source_count from public.duk_customer_collection_followup_status where business_id='22222222-2222-4222-8222-222222222222';
 select coalesce(sum(promise_count),0)::integer into view_count from public.duk_customer_collection_promise_lateness where business_id='22222222-2222-4222-8222-222222222222';
 if source_count=0 or source_count is distinct from view_count then raise exception 'promise lateness counts do not reconcile'; end if;
 if exists(select 1 from public.duk_customer_collection_promise_lateness where business_id<>'22222222-2222-4222-8222-222222222222') then raise exception 'owner sees foreign tenant promise lateness'; end if;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
do $$ begin if exists(select 1 from public.duk_customer_collection_promise_lateness where business_id='22222222-2222-4222-8222-222222222222') then raise exception 'foreign tenant can read promise lateness'; end if; end $$;
reset role;
