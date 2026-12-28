-- Batch 41: suggested next-step guidance is transparent, read-only and tenant scoped.
\set ON_ERROR_STOP on
do $$
begin
 if not exists(select 1 from information_schema.views where table_schema='public' and table_name='duk_customer_collection_priority') then raise exception 'collection priority view missing'; end if;
 if not has_table_privilege('authenticated','public.duk_customer_collection_priority','SELECT')
  or has_table_privilege('anon','public.duk_customer_collection_priority','SELECT')
  or has_table_privilege('authenticated','public.duk_customer_collection_priority','INSERT')
  or has_table_privilege('authenticated','public.duk_customer_collection_priority','UPDATE')
  or has_table_privilege('authenticated','public.duk_customer_collection_priority','DELETE') then raise exception 'collection priority grants are not read-only'; end if;
 if not exists(select 1 from pg_class where oid='public.duk_customer_collection_priority'::regclass
  and coalesce((select option_value::boolean from pg_options_to_table(reloptions) where option_name='security_invoker'),false)) then raise exception 'collection priority must use security_invoker'; end if;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
do $$
begin
 if not exists(select 1 from public.duk_customer_collection_priority
  where business_id='22222222-2222-4222-8222-222222222222'
   and open_invoice_count>0 and total_outstanding>0
   and oldest_open_invoice_age_days is not null
   and priority_band=case
    when overdue_promise_count>0 or oldest_open_invoice_age_days>=90 then 'critical'
    when oldest_open_invoice_age_days>=61 then 'high'
    when oldest_open_invoice_age_days>=31 then 'medium'
    else 'standard' end
   and suggested_next_step=case
    when overdue_promise_count>0 then 'Review the overdue promise and contact the customer manually'
    when oldest_open_invoice_age_days>=90 then 'Review the aged balance and agree a documented next step'
    when oldest_open_invoice_age_days>=61 then 'Contact the customer manually to confirm a payment plan'
    when oldest_open_invoice_age_days>=31 then 'Share the account statement for customer review'
    else 'Monitor the account and confirm any upcoming payment' end) then
  raise exception 'owner collection priority next-step guidance did not reconcile';
 end if;
 if exists(select 1 from public.duk_customer_collection_priority where business_id<>'22222222-2222-4222-8222-222222222222') then raise exception 'owner sees foreign tenant priority'; end if;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
do $$ begin
 if exists(select 1 from public.duk_customer_collection_priority where business_id='22222222-2222-4222-8222-222222222222') then raise exception 'foreign tenant can read collection priority'; end if;
end $$;
reset role;
