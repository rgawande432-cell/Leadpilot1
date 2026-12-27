-- Batch 11 integration: run only after the existing inventory migration on disposable CI PostgreSQL.
begin;
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$
declare
  shop uuid := '22222222-2222-4222-8222-222222222222';
  v_product_id uuid;
  v_supplier_id uuid;
  shop_loc uuid;
  warehouse_loc uuid;
  first_balance numeric;
  second_balance numeric;
  visible_count integer;
begin
  insert into public.duk_products(business_id,name,sku,base_unit)
  values(shop,'Batch 11 catalogue item','B11-UNIQUE-SKU','bag') returning id into v_product_id;
  insert into public.duk_inventory_locations(business_id,name,location_type)
  values(shop,'Batch 11 main location','shop') returning id into shop_loc;
  insert into public.duk_suppliers(business_id,name) values(shop,'Batch 11 supplier') returning id into v_supplier_id;
  insert into public.duk_inventory_locations(business_id,name,location_type)
  values(shop,'Batch 11 warehouse location','warehouse') returning id into warehouse_loc;

  perform public.duk_post_inventory_document(shop,'purchase',shop_loc,'batch11-location-a',
    jsonb_build_array(jsonb_build_object('product_id',v_product_id,'quantity',10,'unit_cost',1)),
    v_supplier_id,null,null,null,current_date,'',true);
  perform public.duk_post_inventory_document(shop,'purchase',warehouse_loc,'batch11-location-b',
    jsonb_build_array(jsonb_build_object('product_id',v_product_id,'quantity',3,'unit_cost',1)),
    v_supplier_id,null,null,null,current_date,'',true);

  select quantity into first_balance from public.duk_stock_balances
    where business_id=shop and product_id=v_product_id and location_id=shop_loc;
  select quantity into second_balance from public.duk_stock_balances
    where business_id=shop and product_id=v_product_id and location_id=warehouse_loc;
  if first_balance <> 10 or second_balance <> 3 then
    raise exception 'Per-location stock isolation failed: shop %, warehouse %',first_balance,second_balance;
  end if;

  perform set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
  select count(*) into visible_count from public.duk_products where id=v_product_id;
  if visible_count <> 0 then raise exception 'Cross-tenant product visibility was not blocked'; end if;
  begin
    insert into public.duk_inventory_locations(business_id,name)
    values(shop,'Foreign owner must not create this');
    raise exception 'Cross-tenant location insert unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;
