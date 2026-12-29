-- Runs only against the ephemeral PostgreSQL service configured by backend-lead-tests.yml.
\set ON_ERROR_STOP on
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
select set_config('ci.product_id', :'product_id', false);
select set_config('ci.location_id', :'location_id', false);
select set_config('ci.supplier_id', :'supplier_id', false);

-- A successful multi-line purchase posts both products atomically in an isolated location.
insert into public.duk_products(business_id,name,base_unit)
values ('22222222-2222-4222-8222-222222222222','CI multi-line product B','bag')
returning id as multi_product_b \gset
insert into public.duk_products(business_id,name,base_unit)
values ('22222222-2222-4222-8222-222222222222','CI multi-line product C','bag')
returning id as multi_product_c \gset
insert into public.duk_inventory_locations(business_id,name)
values ('22222222-2222-4222-8222-222222222222','CI multi-line location')
returning id as multi_location \gset
insert into public.duk_supplier_products(business_id,supplier_id,product_id,last_cost)
values
 ('22222222-2222-4222-8222-222222222222',:'supplier_id',:'multi_product_b',100),
 ('22222222-2222-4222-8222-222222222222',:'supplier_id',:'multi_product_c',100);
select public.duk_post_inventory_document(
 '22222222-2222-4222-8222-222222222222','purchase', :'multi_location',
 'ci-multiline-valid-01',
 jsonb_build_array(
  jsonb_build_object('product_id',:'multi_product_b','quantity',2,'unit_price',100),
  jsonb_build_object('product_id',:'multi_product_c','quantity',3,'unit_price',100)
 ),
 :'supplier_id',null,null,'CI-MULTI-001',current_date,'valid multi-line atomic purchase',true
) as multiline_result \gset
select (:'multiline_result'::jsonb->>'success')::text as multiline_success \gset
\if :multiline_success
\else
\echo 'valid multi-line purchase failed'
\quit 1
\endif
select (select quantity=2 from public.duk_stock_balances where business_id='22222222-2222-4222-8222-222222222222' and product_id=:'multi_product_b' and location_id=:'multi_location')::text as multi_b_ok \gset
\if :multi_b_ok
\else
\echo 'first multi-line balance mismatch'
\quit 1
\endif
select (select quantity=3 from public.duk_stock_balances where business_id='22222222-2222-4222-8222-222222222222' and product_id=:'multi_product_c' and location_id=:'multi_location')::text as multi_c_ok \gset
\if :multi_c_ok
\else
\echo 'second multi-line balance mismatch'
\quit 1
\endif

-- Owner confirmation is mandatory; successful purchase creates document, stock transaction,
-- immutable movement, and the matching balance in one transaction.
select public.duk_post_inventory_document(
 '22222222-2222-4222-8222-222222222222','purchase', :'location_id',
 'ci-purchase-0001',
 jsonb_build_array(jsonb_build_object('product_id',:'product_id','quantity',10,'unit_price',100)),
 :'supplier_id',null,null,'CI-INV-001',current_date,'CI integration purchase',true
) as purchase_result \gset
select (:'purchase_result'::jsonb->>'document_id') as purchase_id \gset
select set_config('ci.purchase_id', :'purchase_id', false);
select :'purchase_result' as purchase_rpc_result;
select ((:'purchase_result'::jsonb->>'success')::boolean)::text as check_purchase \gset
\if :check_purchase
\else
\echo 'purchase RPC failed'
\quit 1
\endif

reset role;
set role service_role;
select business_id, product_id, location_id, quantity from public.duk_stock_balances;
reset role;
set role authenticated;
select auth.uid() as authenticated_uid;
select count(*) as visible_owned_businesses from public.businesses where id='22222222-2222-4222-8222-222222222222';
select count(*) as visible_owned_balances from public.duk_stock_balances where business_id='22222222-2222-4222-8222-222222222222';
select ((select quantity from public.duk_stock_balances where business_id='22222222-2222-4222-8222-222222222222' and product_id=:'product_id' and location_id=:'location_id')=10)::text as check_balance \gset
\if :check_balance
\else
\echo 'stock balance did not equal expected quantity'
\quit 1
\endif

-- Idempotent retry returns the same document and does not double-post stock.
select public.duk_post_inventory_document(
 '22222222-2222-4222-8222-222222222222','purchase', :'location_id',
 'ci-purchase-0001',
 jsonb_build_array(jsonb_build_object('product_id',:'product_id','quantity',10,'unit_price',100)),
 :'supplier_id',null,null,'CI-INV-001',current_date,'CI integration purchase',true
) as duplicate_result \gset
select :'duplicate_result' as duplicate_rpc_result;
select ((:'duplicate_result'::jsonb->>'duplicate')::boolean)::text as check_duplicate \gset
\if :check_duplicate
\else
\echo 'idempotent retry was not marked duplicate'
\quit 1
\endif
select ((select quantity from public.duk_stock_balances where business_id='22222222-2222-4222-8222-222222222222' and product_id=:'product_id' and location_id=:'location_id')=10)::text as check_balance \gset
\if :check_balance
\else
\echo 'stock balance did not equal expected quantity'
\quit 1
\endif

-- Cross-tenant reads are filtered by RLS.
select (select count(*)=0 from public.duk_products where business_id='44444444-4444-4444-8444-444444444444')::text as check_tenant_rls \gset
\if :check_tenant_rls
\else
\echo 'cross-tenant products leaked through RLS'
\quit 1
\endif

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

-- A late invalid line must roll back the document, earlier item rows, movements and balance.
select set_config('ci.rollback_balance_before',(
 select quantity::text from public.duk_stock_balances
 where business_id='22222222-2222-4222-8222-222222222222'
   and product_id=current_setting('ci.product_id')::uuid
   and location_id=current_setting('ci.location_id')::uuid
),false);
select set_config('ci.rollback_ledger_before',(
 select coalesce(sum(quantity_delta),0)::text from public.duk_stock_movements
 where business_id='22222222-2222-4222-8222-222222222222'
   and product_id=current_setting('ci.product_id')::uuid
   and location_id=current_setting('ci.location_id')::uuid
),false);
do $do$
begin
  begin
    perform public.duk_post_inventory_document(
      '22222222-2222-4222-8222-222222222222','purchase', current_setting('ci.location_id')::uuid,
      'ci-atomic-rollback-01',
      jsonb_build_array(
        jsonb_build_object('product_id',current_setting('ci.product_id')::uuid,'quantity',1,'unit_price',100),
        jsonb_build_object('product_id','00000000-0000-4000-8000-000000000001','quantity',1,'unit_price',100)
      ),
      current_setting('ci.supplier_id')::uuid,null,null,null,current_date,'atomic rollback',true
    );
    raise exception 'expected invalid second line to abort purchase';
  exception when sqlstate '22023' then
    null;
  end;
  if exists(select 1 from public.duk_purchases where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='ci-atomic-rollback-01') then
    raise exception 'failed multi-line purchase header was not rolled back';
  end if;
  if exists(select 1 from public.duk_stock_transactions where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key=md5('duk-doc-stock:'||'22222222-2222-4222-8222-222222222222'||':purchase:ci-atomic-rollback-01')) then
    raise exception 'failed multi-line purchase stock transaction was not rolled back';
  end if;
  if (select quantity::text from public.duk_stock_balances
      where business_id='22222222-2222-4222-8222-222222222222'
        and product_id=current_setting('ci.product_id')::uuid
        and location_id=current_setting('ci.location_id')::uuid)
     <> current_setting('ci.rollback_balance_before') then
    raise exception 'failed multi-line purchase changed stock balance';
  end if;
  if (select coalesce(sum(quantity_delta),0)::text from public.duk_stock_movements
      where business_id='22222222-2222-4222-8222-222222222222'
        and product_id=current_setting('ci.product_id')::uuid
        and location_id=current_setting('ci.location_id')::uuid)
     <> current_setting('ci.rollback_ledger_before') then
    raise exception 'failed multi-line purchase changed stock ledger';
  end if;
end $do$;

-- Reusing a document idempotency key with a different payload must fail closed.
do $do$
begin
  begin
    perform public.duk_post_inventory_document(
      '22222222-2222-4222-8222-222222222222','purchase', current_setting('ci.location_id')::uuid,
      'ci-purchase-0001',
      jsonb_build_array(jsonb_build_object('product_id',current_setting('ci.product_id')::uuid,'quantity',11,'unit_price',100)),
      current_setting('ci.supplier_id')::uuid,null,null,'CI-INV-001',current_date,'different payload',true
    );
    raise exception 'expected idempotency payload conflict';
  exception when sqlstate '22023' then
    null;
  end;
end $do$;

-- Return quantities cannot exceed the original purchase quantity; successful returns reduce stock.
select public.duk_post_inventory_document(
 '22222222-2222-4222-8222-222222222222','purchase_return', current_setting('ci.location_id')::uuid,
 'ci-purchase-return-01',
 jsonb_build_array(jsonb_build_object('product_id',current_setting('ci.product_id')::uuid,'quantity',4,'unit_cost',100)),
 null,current_setting('ci.purchase_id')::uuid,'CI test return',null,current_date,'purchase return',true
) as purchase_return_result \gset
select (:'purchase_return_result'::jsonb->>'success') as purchase_return_success;
do $do$
begin
  begin
    perform public.duk_post_inventory_document(
      '22222222-2222-4222-8222-222222222222','purchase_return', current_setting('ci.location_id')::uuid,
      'ci-purchase-return-over-01',
      jsonb_build_array(jsonb_build_object('product_id',current_setting('ci.product_id')::uuid,'quantity',7,'unit_cost',100)),
      null,current_setting('ci.purchase_id')::uuid,'over return',null,current_date,'over purchase return',true
    );
    raise exception 'expected purchase return cap rejection';
  exception when check_violation then
    null;
  end;
end $do$;

-- Sale and customer return update the ledger in opposite directions and enforce return caps.
update public.duk_products set cost_price=100 where business_id='22222222-2222-4222-8222-222222222222' and id=current_setting('ci.product_id')::uuid;
select public.duk_post_inventory_document(
 '22222222-2222-4222-8222-222222222222','sale', current_setting('ci.location_id')::uuid,
 'ci-sale-0001',
 jsonb_build_array(jsonb_build_object('product_id',current_setting('ci.product_id')::uuid,'quantity',2,'unit_price',150)),
 null,null,null,'CI-SALE-001',current_date,'CI integration sale',true
) as sale_result \gset
select (:'sale_result'::jsonb->>'document_id') as sale_id \gset
select set_config('ci.sale_id', :'sale_id', false);
select public.duk_post_inventory_document(
 '22222222-2222-4222-8222-222222222222','sale_return', current_setting('ci.location_id')::uuid,
 'ci-sale-return-01',
 jsonb_build_array(jsonb_build_object('product_id',current_setting('ci.product_id')::uuid,'quantity',1,'unit_price',150)),
 null,current_setting('ci.sale_id')::uuid,'customer return',null,current_date,'sale return',true
) as sale_return_result \gset

-- One of two sold units is returned: net units=1, revenue=150, cost=100, profit=50.
select (units_sold=2 and gross_revenue=300 and cost_of_goods=200 and gross_profit=100
 and returned_units=1 and returned_revenue=150 and returned_cost_of_goods=100
 and net_units_sold=1 and net_revenue=150 and net_cost_of_goods=100 and net_gross_profit=50)::text
 from public.duk_profit_summary
 where business_id='22222222-2222-4222-8222-222222222222'
 and product_id=current_setting('ci.product_id')::uuid
 as return_profit_ok \gset
\if :return_profit_ok
\else
\echo 'profit summary did not reconcile posted sales return into net profit'
\quit 1
\endif
do $do$
begin
  begin
    perform public.duk_post_inventory_document(
      '22222222-2222-4222-8222-222222222222','sale_return', current_setting('ci.location_id')::uuid,
      'ci-sale-return-over-01',
      jsonb_build_array(jsonb_build_object('product_id',current_setting('ci.product_id')::uuid,'quantity',2,'unit_price',150)),
      null,current_setting('ci.sale_id')::uuid,'over return',null,current_date,'over sale return',true
    );
    raise exception 'expected sales return cap rejection';
  exception when check_violation then
    null;
  end;
end $do$;

-- Posted stock ledger rows are immutable even for the service role.
reset role;
set role service_role;
do $do$
begin
  begin
    update public.duk_stock_movements set quantity_delta=quantity_delta
    where business_id='22222222-2222-4222-8222-222222222222';
    raise exception 'expected immutable ledger rejection';
  exception when sqlstate '55000' then
    null;
  end;
end $do$;
reset role;

reset role;
