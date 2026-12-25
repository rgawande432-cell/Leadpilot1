-- Batch 41: priority portfolio summary grants, aggregate reconciliation and tenant isolation.
\set ON_ERROR_STOP on
do $$
begin
 if not exists(select 1 from information_schema.views where table_schema='public' and table_name='duk_customer_collection_priority_summary') then raise exception 'priority summary view missing'; end if;
 if not has_table_privilege('authenticated','public.duk_customer_collection_priority_summary','SELECT')
  or has_table_privilege('anon','public.duk_customer_collection_priority_summary','SELECT')
  or has_table_privilege('authenticated','public.duk_customer_collection_priority_summary','INSERT')
  or has_table_privilege('authenticated','public.duk_customer_collection_priority_summary','UPDATE')
  or has_table_privilege('authenticated','public.duk_customer_collection_priority_summary','DELETE') then raise exception 'priority summary grants are not read-only'; end if;
 if not exists(select 1 from pg_class where oid='public.duk_customer_collection_priority_summary'::regclass
  and coalesce((select option_value::boolean from pg_options_to_table(reloptions) where option_name='security_invoker'),false)) then raise exception 'priority summary must use security_invoker'; end if;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
do $$
begin
 if not exists(select 1 from public.duk_customer_collection_priority_summary
  where business_id='22222222-2222-4222-8222-222222222222') then
  raise exception 'owner priority summary is missing';
 end if;
 if exists(
  with expected as (
   select business_id,priority_band,count(*)::integer as customer_count,
    coalesce(sum(open_invoice_count),0)::integer as open_invoice_count,
    coalesce(sum(total_outstanding),0)::numeric(14,2) as total_outstanding,
    coalesce(sum(overdue_promise_count),0)::integer as overdue_promise_count,
    coalesce(sum(overdue_promise_amount),0)::numeric(14,2) as overdue_promise_amount,
    max(oldest_open_invoice_age_days)::integer as oldest_open_invoice_age_days
   from public.duk_customer_collection_priority
   where business_id='22222222-2222-4222-8222-222222222222'
   group by business_id,priority_band
  )
  select 1 from expected e full join public.duk_customer_collection_priority_summary s
   on s.business_id=e.business_id and s.priority_band=e.priority_band
  where coalesce(e.business_id,s.business_id)='22222222-2222-4222-8222-222222222222'
   and (e.customer_count is distinct from s.customer_count
    or e.open_invoice_count is distinct from s.open_invoice_count
    or e.total_outstanding is distinct from s.total_outstanding
    or e.overdue_promise_count is distinct from s.overdue_promise_count
    or e.overdue_promise_amount is distinct from s.overdue_promise_amount
    or e.oldest_open_invoice_age_days is distinct from s.oldest_open_invoice_age_days)
 ) then raise exception 'priority summary does not reconcile with customer priority rows'; end if;
 if exists(select 1 from public.duk_customer_collection_priority_summary where business_id<>'22222222-2222-4222-8222-222222222222') then raise exception 'owner sees foreign tenant priority summary'; end if;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
do $$ begin
 if exists(select 1 from public.duk_customer_collection_priority_summary where business_id='22222222-2222-4222-8222-222222222222') then raise exception 'foreign tenant can read priority summary'; end if;
end $$;
reset role;
