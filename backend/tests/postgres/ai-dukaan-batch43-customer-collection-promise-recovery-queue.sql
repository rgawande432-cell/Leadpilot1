-- Batch 43: overdue promise recovery queue privileges, cap, guidance and tenant isolation.
\set ON_ERROR_STOP on
do $$ begin
 if not exists(select 1 from information_schema.views where table_schema='public' and table_name='duk_customer_collection_promise_recovery_queue') then raise exception 'promise recovery queue missing'; end if;
 if not has_table_privilege('authenticated','public.duk_customer_collection_promise_recovery_queue','SELECT')
  or has_table_privilege('anon','public.duk_customer_collection_promise_recovery_queue','SELECT')
  or has_table_privilege('authenticated','public.duk_customer_collection_promise_recovery_queue','INSERT')
  or has_table_privilege('authenticated','public.duk_customer_collection_promise_recovery_queue','UPDATE')
  or has_table_privilege('authenticated','public.duk_customer_collection_promise_recovery_queue','DELETE') then raise exception 'promise recovery queue grants are not read-only'; end if;
 if not exists(select 1 from pg_class where oid='public.duk_customer_collection_promise_recovery_queue'::regclass
  and coalesce((select option_value::boolean from pg_options_to_table(reloptions) where option_name='security_invoker'),false)) then raise exception 'promise recovery queue must use security_invoker'; end if;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
do $$ declare source_count integer; queue_count integer; begin
 select count(*)::integer into source_count from public.duk_customer_collection_followup_status
  where business_id='22222222-2222-4222-8222-222222222222' and promise_status='overdue' and outstanding_balance>0;
 select count(*)::integer into queue_count from public.duk_customer_collection_promise_recovery_queue
  where business_id='22222222-2222-4222-8222-222222222222';
 if source_count is distinct from queue_count then raise exception 'recovery queue does not match overdue open promises'; end if;
 if exists(select 1 from public.duk_customer_collection_promise_recovery_queue
  where promise_status is not null) then raise exception 'unexpected source status field'; end if;
 if exists(select 1 from public.duk_customer_collection_promise_recovery_queue
  where recoverable_promise_amount>greatest(outstanding_balance,0)) then raise exception 'recovery amount exceeds outstanding balance'; end if;
 if exists(select 1 from public.duk_customer_collection_promise_recovery_queue
  where recovery_band not in ('overdue_1_7_days','overdue_8_30_days','overdue_over_30_days')
   or suggested_manual_step is null) then raise exception 'recovery guidance missing'; end if;
 if exists(select 1 from public.duk_customer_collection_promise_recovery_queue
  where business_id<>'22222222-2222-4222-8222-222222222222') then raise exception 'owner sees foreign tenant recovery rows'; end if;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
do $$ begin
 if exists(select 1 from public.duk_customer_collection_promise_recovery_queue where business_id='22222222-2222-4222-8222-222222222222') then raise exception 'foreign tenant can read recovery queue'; end if;
end $$;
reset role;
