-- Runs only against the ephemeral PostgreSQL service configured by backend-lead-tests.yml.
\set ON_ERROR_STOP on
create or replace function pg_temp.assert_true(p_condition boolean,p_message text)
returns void language plpgsql as $
begin
 if p_condition is distinct from true then raise exception '%',p_message; end if;
end $;
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);

insert into public.duk_categories(business_id,name)
values ('22222222-2222-4222-8222-222222222222','CI category');
insert into public.duk_products(business_id,name,base_unit)
values ('22222222-2222-4222-8222-222222222222','CI cement bag','bag')
returning id as product_id \gset
insert into public.duk_inventory_locations(business_id,name)
values ('22222222-2222-4222-8222-222222222222','CI shop')
returning id as location_id \gset
insert into public.duk_suppliers(business_id,name)
values ('22222222-2222-4222-8222-222222222222','CI supplier')
returning id as supplier_id \gset
insert into public.duk_supplier_products(business_id,supplier_id,product_id,last_cost)
values ('22222222-2222-4222-8222-222222222222', :'supplier_id', :'product_id', 100);

-- Owner confirmation is mandatory; successful purchase creates document, stock transaction,
-- immutable movement, and the matching balance in one transaction.
select public.duk_post_inventory_document(
 '22222222-2222-4222-8222-222222222222','purchase', :'location_id',
 'ci-purchase-0001',
 jsonb_build_array(jsonb_build_object('product_id',:'product_id','quantity',10,'unit_price',100)),
 :'supplier_id',null,null,'CI-INV-001',current_date,'CI integration purchase',true
) as purchase_result \gset
select :'purchase_result' as purchase_rpc_result;
select pg_temp.assert_true((:'purchase_result'::jsonb->>'success')::boolean,'purchase RPC failed');
reset role;
set role service_role;
select business_id, product_id, location_id, quantity from public.duk_stock_balances;
reset role;
set role authenticated;
select auth.uid() as authenticated_uid;
select count(*) as visible_owned_businesses from public.businesses where id='22222222-2222-4222-8222-222222222222';
select count(*) as visible_owned_balances from public.duk_stock_balances where business_id='22222222-2222-4222-8222-222222222222';
select pg_temp.assert_true((select quantity from public.duk_stock_balances where business_id='22222222-2222-4222-8222-222222222222' and product_id=:'product_id' and location_id=:'location_id')=10,'stock balance did not equal expected quantity');

-- Idempotent retry returns the same document and does not double-post stock.
select public.duk_post_inventory_document(
 '22222222-2222-4222-8222-222222222222','purchase', :'location_id',
 'ci-purchase-0001',
 jsonb_build_array(jsonb_build_object('product_id',:'product_id','quantity',10,'unit_price',100)),
 :'supplier_id',null,null,'CI-INV-001',current_date,'CI integration purchase',true
) as duplicate_result \gset
select :'duplicate_result' as duplicate_rpc_result;
select pg_temp.assert_true((:'duplicate_result'::jsonb->>'duplicate')::boolean,'idempotent retry was not marked duplicate');
select pg_temp.assert_true((select quantity from public.duk_stock_balances where business_id='22222222-2222-4222-8222-222222222222' and product_id=:'product_id' and location_id=:'location_id')=10,'stock balance did not equal expected quantity');

-- Cross-tenant reads are filtered by RLS.
select pg_temp.assert_true((select count(*)=0 from public.duk_products where business_id='44444444-4444-4444-8444-444444444444'),'cross-tenant products leaked through RLS');

-- A caller cannot post a document for another business.
do $$
begin
  begin
    perform public.duk_post_inventory_document(
      '44444444-4444-4444-8444-444444444444','purchase',
      (select id from public.duk_inventory_locations where business_id='22222222-2222-4222-8222-222222222222' limit 1),
      'ci-cross-tenant-001','[{"product_id":"00000000-0000-4000-8000-000000000001","quantity":1,"unit_price":1}]'::jsonb,
      null,null,null,null,current_date,'cross tenant',true
    );
    raise exception 'expected owner isolation rejection';
  exception when insufficient_privilege then
    null;
  end;
end $$;

-- Missing owner confirmation must fail closed.
do $$
begin
  begin
    perform public.duk_post_inventory_document(
      '22222222-2222-4222-8222-222222222222','purchase',
      (select id from public.duk_inventory_locations where business_id='22222222-2222-4222-8222-222222222222' limit 1),
      'ci-no-confirm-001','[{"product_id":"00000000-0000-4000-8000-000000000001","quantity":1,"unit_price":1}]'::jsonb,
      null,null,null,null,current_date,'missing confirmation',false
    );
    raise exception 'expected owner confirmation rejection';
  exception when insufficient_privilege then
    null;
  end;
end $$;

reset role;
