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
 declare direct_customers integer; summary_customers integer; direct_outstanding numeric(14,2); summary_outstanding numeric(14,2);
 begin
  select count(*)::integer,coalesce(sum(total_outstanding),0)::numeric(14,2)
   into direct_customers,direct_outstanding
   from public.duk_customer_collection_priority
   where business_id='22222222-2222-4222-8222-222222222222';
  select coalesce(sum(customer_count),0)::integer,coalesce(sum(total_outstanding),0)::numeric(14,2)
   into summary_customers,summary_outstanding
   from public.duk_customer_collection_priority_summary
   where business_id='22222222-2222-4222-8222-222222222222';
  if direct_customers is distinct from summary_customers
    or direct_outstanding is distinct from summary_outstanding then
   raise exception 'priority summary does not reconcile with customer priority rows';
  end if;
 end;

 if exists(select 1 from public.duk_customer_collection_priority_summary where business_id<>'22222222-2222-4222-8222-222222222222') then raise exception 'owner sees foreign tenant priority summary'; end if;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
do $$ begin
 if exists(select 1 from public.duk_customer_collection_priority_summary where business_id='22222222-2222-4222-8222-222222222222') then raise exception 'foreign tenant can read priority summary'; end if;
end $$;
reset role;
