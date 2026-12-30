-- Batch 16 atomic physical stock-count integration. Disposable PostgreSQL only.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$
declare
 shop uuid := '22222222-2222-4222-8222-222222222222';
 v_product_id uuid; v_location_id uuid; v_supplier_id uuid;
 seeded jsonb; counted jsonb; retried jsonb; stale jsonb;
 balance numeric; operation_count integer;
begin
 insert into public.duk_products(business_id,name,sku,base_unit)
 values(shop,'Batch 16 atomic count product','B16-COUNT-SKU','piece') returning id into v_product_id;
 insert into public.duk_inventory_locations(business_id,name,location_type)
 values(shop,'Batch 16 atomic count location','shop') returning id into v_location_id;
 insert into public.duk_suppliers(business_id,name)
 values(shop,'Batch 16 atomic count supplier') returning id into v_supplier_id;
 seeded:=public.duk_post_inventory_document(shop,'purchase',v_location_id,'B16-COUNT-SEED',
   jsonb_build_array(jsonb_build_object('product_id',v_product_id,'quantity',20,'unit_cost',1)),
   v_supplier_id,null,null,null,current_date,'',true);
 if not coalesce((seeded->>'success')::boolean,false) then raise exception 'Could not seed count fixture: %',seeded; end if;

 begin
  perform public.duk_post_stock_count_quarantine_aware(shop,v_location_id,v_product_id,20,0,19,null,null,'B16-COUNT-NO-CONFIRM',false);
  raise exception 'Unconfirmed physical stock count unexpectedly succeeded';
 exception when insufficient_privilege then null;
 end;
 begin
  perform public.duk_post_stock_count_quarantine_aware(shop,v_location_id,v_product_id,20,0,19,null,null,'B16-COUNT-NULL-CONFIRM',null);
  raise exception 'NULL-confirmed physical stock count unexpectedly succeeded';
 exception when insufficient_privilege then null;
 end;

 counted:=public.duk_post_stock_count_quarantine_aware(shop,v_location_id,v_product_id,20,0,17,null,null,'B16-COUNT-0001',true);
 if not coalesce((counted->>'success')::boolean,false) or coalesce((counted->>'duplicate')::boolean,false)
 then raise exception 'Expected first atomic count to post: %',counted; end if;
 retried:=public.duk_post_stock_count_quarantine_aware(shop,v_location_id,v_product_id,20,0,17,null,null,'B16-COUNT-0001',true);
 if not coalesce((retried->>'duplicate')::boolean,false) then raise exception 'Retry was not idempotent: %',retried; end if;

 stale:=public.duk_post_stock_count_quarantine_aware(shop,v_location_id,v_product_id,20,0,15,null,null,'B16-COUNT-STALE',true);
 if not coalesce((stale->>'conflict')::boolean,false) or (stale->>'current_gross_quantity')::numeric<>17
 then raise exception 'Stale count was not rejected with current balance: %',stale; end if;

 select quantity into balance from public.duk_stock_balances
 where business_id=shop and product_id=v_product_id and location_id=v_location_id;
 if balance<>17 then raise exception 'Expected balance 17 after stale count rejection, got %',balance; end if;
 select count(*) into operation_count from public.duk_stock_count_operations
 where business_id=shop and idempotency_key='B16-COUNT-0001';
 if operation_count<>1 then raise exception 'Expected one successful count operation, got %',operation_count; end if;

 begin
  perform public.duk_post_stock_count_quarantine_aware('33333333-3333-4333-8333-333333333333',
    v_location_id,v_product_id,17,0,18,null,null,'B16-FOREIGN-COUNT',true);
  raise exception 'Foreign owner unexpectedly posted a stock count';
 exception when insufficient_privilege then null;
 end;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
do $$
declare visible_count integer;
begin
 select count(*) into visible_count from public.duk_stock_count_operations
 where business_id='22222222-2222-4222-8222-222222222222';
 if visible_count<>0 then raise exception 'Foreign owner can read another shop count operations'; end if;
 begin
  insert into public.duk_stock_count_operations(business_id,idempotency_key,request_hash,created_by)
  values('22222222-2222-4222-8222-222222222222','B16-FORGED','forged',
    '33333333-3333-4333-8333-333333333333');
  raise exception 'Direct count-operation insert unexpectedly succeeded';
 exception when insufficient_privilege then null;
 end;
end $$;
rollback;
