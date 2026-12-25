-- Batch 32 customer activity feed index/security regression; disposable PostgreSQL only.
\set ON_ERROR_STOP on
do $$
declare v_expected text[]:=array[
 'duk_sales_customer_activity_feed_idx',
 'duk_sale_payment_events_activity_feed_idx',
 'duk_sale_payment_refunds_activity_feed_idx',
 'duk_sale_customer_events_activity_feed_idx'
]; v_missing text[];
begin
 select array_agg(name) into v_missing
 from unnest(v_expected) name
 where not exists(select 1 from pg_indexes where schemaname='public' and indexname=name);
 if v_missing is not null then raise exception 'missing customer activity feed indexes: %',v_missing; end if;
 if not has_table_privilege('authenticated','public.duk_customer_account_activity','SELECT')
  or has_table_privilege('authenticated','public.duk_customer_account_activity','INSERT')
  or has_table_privilege('authenticated','public.duk_customer_account_activity','UPDATE')
  or has_table_privilege('authenticated','public.duk_customer_account_activity','DELETE')
  or has_table_privilege('anon','public.duk_customer_account_activity','SELECT') then
  raise exception 'customer activity feed must remain authenticated read-only';
 end if;
 if (select is_updatable from information_schema.views where table_schema='public' and table_name='duk_customer_account_activity')<>'NO' then
  raise exception 'customer activity feed must remain non-updatable';
 end if;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
do $$
begin
 if not exists(select 1 from public.duk_customer_account_activity where business_id='22222222-2222-4222-8222-222222222222') then
  raise exception 'owner cannot read own customer activity feed';
 end if;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
do $$
begin
 if exists(select 1 from public.duk_customer_account_activity where business_id='22222222-2222-4222-8222-222222222222') then
  raise exception 'foreign tenant can read customer activity feed';
 end if;
end $$;
reset role;
