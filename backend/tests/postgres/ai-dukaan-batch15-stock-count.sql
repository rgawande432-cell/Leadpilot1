-- Batch 15 physical stock-count adjustment integration. Disposable CI PostgreSQL only.
begin;
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$
declare
 shop uuid := '22222222-2222-4222-8222-222222222222';
 v_product_id uuid; v_location_id uuid; seeded jsonb; adjusted jsonb; duplicate_result jsonb;
 balance numeric;
begin
 insert into public.duk_products(business_id,name,sku,base_unit)
 values(shop,'Batch 15 count product','B15-COUNT-SKU','piece') returning id into v_product_id;
 insert into public.duk_inventory_locations(business_id,name,location_type)
 values(shop,'Batch 15 count location','shop') returning id into v_location_id;
 seeded := public.duk_post_stock_transaction(shop,v_location_id,'B15-SEED-0001','purchase',
   jsonb_build_array(jsonb_build_object('product_id',v_product_id,'quantity_delta',20)));
 if not coalesce((seeded->>'success')::boolean,false) then raise exception 'Could not seed count fixture'; end if;
 adjusted := public.duk_post_stock_transaction(shop,v_location_id,'B15-COUNT-0001','manual_adjustment',
   jsonb_build_array(jsonb_build_object('product_id',v_product_id,'quantity_delta',-3)));
 if not coalesce((adjusted->>'success')::boolean,false) then raise exception 'Count variance was not posted'; end if;
 select sb.quantity into balance from public.duk_stock_balances sb
  where sb.business_id=shop and sb.product_id=v_product_id and sb.location_id=v_location_id;
 if balance <> 17 then raise exception 'Expected counted balance 17, got %',balance; end if;
 duplicate_result := public.duk_post_stock_transaction(shop,v_location_id,'B15-COUNT-0001','manual_adjustment',
   jsonb_build_array(jsonb_build_object('product_id',v_product_id,'quantity_delta',-3)));
 if not coalesce((duplicate_result->>'duplicate')::boolean,false) then raise exception 'Retry was not idempotent'; end if;
 begin
  perform public.duk_post_stock_transaction('33333333-3333-4333-8333-333333333333',v_location_id,'B15-FOREIGN-01','manual_adjustment',
   jsonb_build_array(jsonb_build_object('product_id',v_product_id,'quantity_delta',1)));
  raise exception 'Foreign owner unexpectedly posted a count adjustment';
 exception when insufficient_privilege then null;
 end;
end $$;
rollback;
