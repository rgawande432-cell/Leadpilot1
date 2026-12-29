-- Returned expiry-lot disposition integration. Disposable PostgreSQL only.
begin;
set local role service_role;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $test$
declare
  shop uuid:='22222222-2222-4222-8222-222222222222';
  v_product_id uuid;
  v_location_id uuid;
  v_supplier_id uuid;
  v_lot_id uuid;
  v_sale_id uuid;
  v_sale_item_id uuid;
  v_allocation_id uuid;
  v_return_a uuid;
  v_return_b uuid;
  v_return_item_a uuid;
  v_return_item_b uuid;
  v_result jsonb;
  v_balance numeric(14,3);
  v_lot_remaining numeric(14,3);
  v_disposed numeric(14,3);
  v_quarantined numeric(14,3);
begin
  insert into public.duk_products(business_id,name,sku,base_unit)
  values(shop,'B45 return disposition product','B45-RETURN-DISP','piece')
  returning id into v_product_id;
  insert into public.duk_inventory_locations(business_id,name,location_type)
  values(shop,'B45 return disposition location','shop')
  returning id into v_location_id;
  insert into public.duk_suppliers(business_id,name)
  values(shop,'B45 return disposition supplier')
  returning id into v_supplier_id;

  perform public.duk_post_inventory_document(
    shop,'purchase',v_location_id,'B45-RETURN-STOCK-SEED',
    jsonb_build_array(jsonb_build_object('v_product_id',v_product_id,'quantity',10,'unit_cost',10)),
    v_supplier_id,null,null,null,current_date,'return disposition opening stock',true
  );
  v_result:=public.duk_register_expiry_lot(
    shop,v_product_id,v_location_id,'B45-RETURN-LOT',10,current_date+30,'original receipt'
  );
  v_lot_id:=(v_result->>'v_lot_id')::uuid;

  v_result:=public.duk_post_inventory_document(
    shop,'sale',v_location_id,'B45-RETURN-SALE',
    jsonb_build_array(jsonb_build_object('v_product_id',v_product_id,'quantity',5,'unit_price',20)),
    null,null,null,null,current_date,'sale with FEFO trace',true
  );
  v_sale_id:=(v_result->>'document_id')::uuid;
  select id into v_sale_item_id from public.duk_sale_items
    where business_id=shop and v_sale_id=v_sale_id and v_product_id=v_product_id;
  select id into v_allocation_id from public.duk_expiry_lot_allocations
    where business_id=shop and v_sale_id=v_sale_id and v_sale_item_id=v_sale_item_id and v_lot_id=v_lot_id;
  if v_allocation_id is null then raise exception 'Original sale lot allocation missing'; end if;

  v_result:=public.duk_post_inventory_document(
    shop,'sale_return',v_location_id,'B45-RETURN-A',
    jsonb_build_array(jsonb_build_object('v_product_id',v_product_id,'quantity',3,'unit_price',20)),
    null,v_sale_id,'Partial customer return A',null,current_date,'first partial return',true
  );
  v_return_a:=(v_result->>'document_id')::uuid;
  select id into v_return_item_a from public.duk_sales_return_items
    where business_id=shop and return_id=v_return_a and v_product_id=v_product_id;
  if (select original_sale_item_id from public.duk_sales_return_items where id=v_return_item_a)<>v_sale_item_id then
    raise exception 'Return line did not preserve original sale-item trace';
  end if;

  v_result:=public.duk_dispose_sales_return_lot(
    shop,v_return_item_a,v_allocation_id,1,'restock','Sealed and inspected','B45-DISP-RESTOCK',true
  );
  if not coalesce((v_result->>'success')::boolean,false) then raise exception 'Restock disposition failed: %',v_result; end if;
  v_result:=public.duk_dispose_sales_return_lot(
    shop,v_return_item_a,v_allocation_id,1,'restock','Sealed and inspected','B45-DISP-RESTOCK',true
  );
  if not coalesce((v_result->>'duplicate')::boolean,false) then raise exception 'Idempotent retry duplicated a restock'; end if;
  v_result:=public.duk_dispose_sales_return_lot(
    shop,v_return_item_a,v_allocation_id,1,'quarantine','Packaging opened; hold for review','B45-DISP-QUARANTINE',true
  );
  if not coalesce((v_result->>'success')::boolean,false) then raise exception 'Quarantine disposition failed: %',v_result; end if;
  begin
    perform public.duk_dispose_sales_return_lot(
      shop,v_return_item_a,v_allocation_id,1.001,'damage','Excess return line quantity','B45-DISP-TOO-MUCH',true
    );
    raise exception 'Disposition above posted return line quantity unexpectedly succeeded';
  exception when check_violation then null;
  end;
  v_result:=public.duk_dispose_sales_return_lot(
    shop,v_return_item_a,v_allocation_id,1,'damage','Broken seal; remove from saleable stock','B45-DISP-DAMAGE-A',true
  );
  if (v_result->>'stock_transaction_id') is null then raise exception 'Damage disposition did not post compensating stock ledger transaction'; end if;

  -- Expiry may elapse between sale and customer return; restock must fail closed.
  update public.duk_expiry_lots set expires_on=current_date-1 where business_id=shop and id=v_lot_id;
  v_result:=public.duk_post_inventory_document(
    shop,'sale_return',v_location_id,'B45-RETURN-B',
    jsonb_build_array(jsonb_build_object('v_product_id',v_product_id,'quantity',2,'unit_price',20)),
    null,v_sale_id,'Second partial customer return',null,current_date,'second partial return',true
  );
  v_return_b:=(v_result->>'document_id')::uuid;
  select id into v_return_item_b from public.duk_sales_return_items
    where business_id=shop and return_id=v_return_b and v_product_id=v_product_id;
  begin
    perform public.duk_dispose_sales_return_lot(
      shop,v_return_item_b,v_allocation_id,0.5,'restock','Expired lot must not re-enter FEFO','B45-DISP-EXPIRED-RESTOCK',true
    );
    raise exception 'Expired lot restock unexpectedly succeeded';
  exception when check_violation then null;
  end;
  v_result:=public.duk_dispose_sales_return_lot(
    shop,v_return_item_b,v_allocation_id,1,'quarantine','Expired on return; v_quarantined','B45-DISP-EXPIRED-QUARANTINE',true
  );
  if not coalesce((v_result->>'success')::boolean,false) then raise exception 'Expired quarantine failed'; end if;
  v_result:=public.duk_dispose_sales_return_lot(
    shop,v_return_item_b,v_allocation_id,1,'damage','Expired and damaged; write off','B45-DISP-EXPIRED-DAMAGE',true
  );
  if (v_result->>'stock_transaction_id') is null then raise exception 'Expired damage did not post stock correction'; end if;

  select remaining_quantity into v_lot_remaining from public.duk_expiry_lots where id=v_lot_id;
  select quantity into v_balance from public.duk_stock_balances
    where business_id=shop and v_product_id=v_product_id and v_location_id=v_location_id;
  select coalesce(sum(quantity),0) into v_disposed from public.duk_sales_return_lot_dispositions
    where business_id=shop and v_allocation_id=v_allocation_id;
  select coalesce(sum(quantity),0) into v_quarantined from public.duk_sales_return_lot_dispositions
    where business_id=shop and v_allocation_id=v_allocation_id and disposition='quarantine';
  if v_disposed<>5 then raise exception 'Expected 5 units dispositioned exactly once; got %',v_disposed; end if;
  if v_lot_remaining<>6 then raise exception 'Restock/FEFO v_balance mismatch: expected 6, got %',v_lot_remaining; end if;
  if v_quarantined<>2 then raise exception 'Expected 2 v_quarantined units, got %',v_quarantined; end if;
  if v_balance<>v_lot_remaining+v_quarantined then
    raise exception 'Aggregate stock does not reconcile to saleable lot plus v_quarantined stock: v_balance %, lot %, quarantine %',v_balance,v_lot_remaining,v_quarantined;
  end if;

  begin
    perform public.duk_dispose_sales_return_lot(
      shop,v_return_item_b,v_allocation_id,0.001,'quarantine','Over allocation','B45-DISP-OVER-ALLOCATION',true
    );
    raise exception 'Cumulative disposition above original sale allocation unexpectedly succeeded';
  exception when check_violation then null;
  end;
  begin
    perform public.duk_dispose_sales_return_lot(
      shop,v_return_item_b,v_allocation_id,0.1,'quarantine','No owner confirmation','B45-DISP-NO-CONFIRM',false
    );
    raise exception 'Unconfirmed disposition unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.duk_dispose_sales_return_lot(
      shop,v_return_item_b,gen_random_uuid(),0.1,'quarantine','Wrong allocation','B45-DISP-WRONG-LOT',true
    );
    raise exception 'Wrong allocation unexpectedly succeeded';
  exception when sqlstate '22023' then null;
  end;
  begin
    update public.duk_sales_return_lot_dispositions set reason='tampered'
    where business_id=shop and id=(select id from public.duk_sales_return_lot_dispositions where business_id=shop limit 1);
    raise exception 'Disposition audit was mutable';
  exception when insufficient_privilege or sqlstate '55000' then null;
  end;
end;
$test$;

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
do $tenant$
declare n integer;
begin
 select count(*) into n from public.duk_sales_return_lot_dispositions
 where business_id='22222222-2222-4222-8222-222222222222';
 if n<>0 then raise exception 'Foreign owner can read return lot disposition history'; end if;
 begin
  perform public.duk_dispose_sales_return_lot(
   '22222222-2222-4222-8222-222222222222',gen_random_uuid(),gen_random_uuid(),1,
   'quarantine','foreign owner','B45-DISP-FOREIGN',true
  );
  raise exception 'Foreign owner created a return lot disposition';
 exception when insufficient_privilege then null;
 end;
end;
$tenant$;
rollback;
