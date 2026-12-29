-- Returned expiry-lot disposition integration. Disposable PostgreSQL only.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $test$
declare
  shop uuid:='22222222-2222-4222-8222-222222222222';
  product_id uuid;
  location_id uuid;
  supplier_id uuid;
  lot_id uuid;
  sale_id uuid;
  sale_item_id uuid;
  allocation_id uuid;
  return_a uuid;
  return_b uuid;
  return_item_a uuid;
  return_item_b uuid;
  result jsonb;
  balance numeric(14,3);
  lot_remaining numeric(14,3);
  disposed numeric(14,3);
  quarantined numeric(14,3);
begin
  insert into public.duk_products(business_id,name,sku,base_unit)
  values(shop,'B45 return disposition product','B45-RETURN-DISP','piece')
  returning id into product_id;
  insert into public.duk_inventory_locations(business_id,name,location_type)
  values(shop,'B45 return disposition location','shop')
  returning id into location_id;
  insert into public.duk_suppliers(business_id,name)
  values(shop,'B45 return disposition supplier')
  returning id into supplier_id;

  perform public.duk_post_inventory_document(
    shop,'purchase',location_id,'B45-RETURN-STOCK-SEED',
    jsonb_build_array(jsonb_build_object('product_id',product_id,'quantity',10,'unit_cost',10)),
    supplier_id,null,null,null,current_date,'return disposition opening stock',true
  );
  result:=public.duk_register_expiry_lot(
    shop,product_id,location_id,'B45-RETURN-LOT',10,current_date+30,'original receipt'
  );
  lot_id:=(result->>'lot_id')::uuid;

  result:=public.duk_post_inventory_document(
    shop,'sale',location_id,'B45-RETURN-SALE',
    jsonb_build_array(jsonb_build_object('product_id',product_id,'quantity',5,'unit_price',20)),
    null,null,null,null,current_date,'sale with FEFO trace',true
  );
  sale_id:=(result->>'document_id')::uuid;
  select id into sale_item_id from public.duk_sale_items
    where business_id=shop and sale_id=sale_id and product_id=product_id;
  select id into allocation_id from public.duk_expiry_lot_allocations
    where business_id=shop and sale_id=sale_id and sale_item_id=sale_item_id and lot_id=lot_id;
  if allocation_id is null then raise exception 'Original sale lot allocation missing'; end if;

  result:=public.duk_post_inventory_document(
    shop,'sale_return',location_id,'B45-RETURN-A',
    jsonb_build_array(jsonb_build_object('product_id',product_id,'quantity',3,'unit_price',20)),
    null,sale_id,'Partial customer return A',null,current_date,'first partial return',true
  );
  return_a:=(result->>'document_id')::uuid;
  select id into return_item_a from public.duk_sales_return_items
    where business_id=shop and return_id=return_a and product_id=product_id;
  if (select original_sale_item_id from public.duk_sales_return_items where id=return_item_a)<>sale_item_id then
    raise exception 'Return line did not preserve original sale-item trace';
  end if;

  result:=public.duk_dispose_sales_return_lot(
    shop,return_item_a,allocation_id,1,'restock','Sealed and inspected','B45-DISP-RESTOCK',true
  );
  if not coalesce((result->>'success')::boolean,false) then raise exception 'Restock disposition failed: %',result; end if;
  result:=public.duk_dispose_sales_return_lot(
    shop,return_item_a,allocation_id,1,'restock','Sealed and inspected','B45-DISP-RESTOCK',true
  );
  if not coalesce((result->>'duplicate')::boolean,false) then raise exception 'Idempotent retry duplicated a restock'; end if;
  result:=public.duk_dispose_sales_return_lot(
    shop,return_item_a,allocation_id,1,'quarantine','Packaging opened; hold for review','B45-DISP-QUARANTINE',true
  );
  if not coalesce((result->>'success')::boolean,false) then raise exception 'Quarantine disposition failed: %',result; end if;
  begin
    perform public.duk_dispose_sales_return_lot(
      shop,return_item_a,allocation_id,1.001,'damage','Excess return line quantity','B45-DISP-TOO-MUCH',true
    );
    raise exception 'Disposition above posted return line quantity unexpectedly succeeded';
  exception when check_violation then null;
  end;
  result:=public.duk_dispose_sales_return_lot(
    shop,return_item_a,allocation_id,1,'damage','Broken seal; remove from saleable stock','B45-DISP-DAMAGE-A',true
  );
  if (result->>'stock_transaction_id') is null then raise exception 'Damage disposition did not post compensating stock ledger transaction'; end if;

  -- Expiry may elapse between sale and customer return; restock must fail closed.
  update public.duk_expiry_lots set expires_on=current_date-1 where business_id=shop and id=lot_id;
  result:=public.duk_post_inventory_document(
    shop,'sale_return',location_id,'B45-RETURN-B',
    jsonb_build_array(jsonb_build_object('product_id',product_id,'quantity',2,'unit_price',20)),
    null,sale_id,'Second partial customer return',null,current_date,'second partial return',true
  );
  return_b:=(result->>'document_id')::uuid;
  select id into return_item_b from public.duk_sales_return_items
    where business_id=shop and return_id=return_b and product_id=product_id;
  begin
    perform public.duk_dispose_sales_return_lot(
      shop,return_item_b,allocation_id,0.5,'restock','Expired lot must not re-enter FEFO','B45-DISP-EXPIRED-RESTOCK',true
    );
    raise exception 'Expired lot restock unexpectedly succeeded';
  exception when check_violation then null;
  end;
  result:=public.duk_dispose_sales_return_lot(
    shop,return_item_b,allocation_id,1,'quarantine','Expired on return; quarantined','B45-DISP-EXPIRED-QUARANTINE',true
  );
  if not coalesce((result->>'success')::boolean,false) then raise exception 'Expired quarantine failed'; end if;
  result:=public.duk_dispose_sales_return_lot(
    shop,return_item_b,allocation_id,1,'damage','Expired and damaged; write off','B45-DISP-EXPIRED-DAMAGE',true
  );
  if (result->>'stock_transaction_id') is null then raise exception 'Expired damage did not post stock correction'; end if;

  select remaining_quantity into lot_remaining from public.duk_expiry_lots where id=lot_id;
  select quantity into balance from public.duk_stock_balances
    where business_id=shop and product_id=product_id and location_id=location_id;
  select coalesce(sum(quantity),0) into disposed from public.duk_sales_return_lot_dispositions
    where business_id=shop and allocation_id=allocation_id;
  select coalesce(sum(quantity),0) into quarantined from public.duk_sales_return_lot_dispositions
    where business_id=shop and allocation_id=allocation_id and disposition='quarantine';
  if disposed<>5 then raise exception 'Expected 5 units dispositioned exactly once; got %',disposed; end if;
  if lot_remaining<>6 then raise exception 'Restock/FEFO balance mismatch: expected 6, got %',lot_remaining; end if;
  if quarantined<>2 then raise exception 'Expected 2 quarantined units, got %',quarantined; end if;
  if balance<>lot_remaining+quarantined then
    raise exception 'Aggregate stock does not reconcile to saleable lot plus quarantined stock: balance %, lot %, quarantine %',balance,lot_remaining,quarantined;
  end if;

  begin
    perform public.duk_dispose_sales_return_lot(
      shop,return_item_b,allocation_id,0.001,'quarantine','Over allocation','B45-DISP-OVER-ALLOCATION',true
    );
    raise exception 'Cumulative disposition above original sale allocation unexpectedly succeeded';
  exception when check_violation then null;
  end;
  begin
    perform public.duk_dispose_sales_return_lot(
      shop,return_item_b,allocation_id,0.1,'quarantine','No owner confirmation','B45-DISP-NO-CONFIRM',false
    );
    raise exception 'Unconfirmed disposition unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.duk_dispose_sales_return_lot(
      shop,return_item_b,gen_random_uuid(),0.1,'quarantine','Wrong allocation','B45-DISP-WRONG-LOT',true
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
