-- Batch 44 recovery summary security, aggregation and tenant isolation.
\set ON_ERROR_STOP on
do $$ begin
 if not exists(select 1 from information_schema.views where table_schema='public' and table_name='duk_customer_collection_promise_recovery_summary') then raise exception 'recovery summary missing'; end if;
 if not has_table_privilege('authenticated','public.duk_customer_collection_promise_recovery_summary','SELECT')
  or has_table_privilege('anon','public.duk_customer_collection_promise_recovery_summary','SELECT')
  or has_table_privilege('authenticated','public.duk_customer_collection_promise_recovery_summary','INSERT')
  or has_table_privilege('authenticated','public.duk_customer_collection_promise_recovery_summary','UPDATE')
  or has_table_privilege('authenticated','public.duk_customer_collection_promise_recovery_summary','DELETE') then raise exception 'recovery summary grants not read-only'; end if;
 if not exists(select 1 from pg_class where oid='public.duk_customer_collection_promise_recovery_summary'::regclass
  and coalesce((select option_value::boolean from pg_options_to_table(reloptions) where option_name='security_invoker'),false)) then raise exception 'recovery summary must use security_invoker'; end if;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
do $$ declare q_count integer; s_count integer; q_amount numeric; s_amount numeric; begin
 select count(*)::integer,coalesce(sum(recoverable_promise_amount),0) into q_count,q_amount
 from public.duk_customer_collection_promise_recovery_queue where business_id='22222222-2222-4222-8222-222222222222';
 select coalesce(sum(overdue_promise_count),0)::integer,coalesce(sum(recoverable_exposure),0) into s_count,s_amount
 from public.duk_customer_collection_promise_recovery_summary where business_id='22222222-2222-4222-8222-222222222222';
 if q_count is distinct from s_count or q_amount is distinct from s_amount then raise exception 'recovery summary does not reconcile to queue'; end if;
 if exists(select 1 from public.duk_customer_collection_promise_recovery_summary where business_id<>'22222222-2222-4222-8222-222222222222') then raise exception 'owner sees foreign recovery summary'; end if;
 if exists(select 1 from public.duk_customer_collection_promise_recovery_summary where recovery_band not in ('overdue_1_7_days','overdue_8_30_days','overdue_over_30_days')) then raise exception 'invalid recovery band'; end if;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
do $$ begin
 if exists(select 1 from public.duk_customer_collection_promise_recovery_summary where business_id='22222222-2222-4222-8222-222222222222') then raise exception 'foreign tenant can read recovery summary'; end if;
end $$;
reset role;
