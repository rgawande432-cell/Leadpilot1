-- Returned expiry-lot disposition integration. Disposable PostgreSQL only.
begin;
set local role service_role;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $test$
declare
  v_shop uuid:='22222222-2222-4222-8222-222222222222';
  v_product uuid;
  v_location uuid;
  v_supplier uuid;
  v_early_lot uuid;
  v_late_lot uuid;
  v_sale uuid;
  v_sale_item uuid;
  v_early_allocation uuid;
  v_late_allocation uuid;
  v_return_a uuid;
  v_return_b uuid;
  v_return_item_a uuid;
  v_return_item_b uuid;
  v_result jsonb;
  v_balance numeric(14,3);
  v_early_remaining numeric(14,3);
  v_late_remaining numeric(14,3);
  v_disposed numeric(14,3);
  v_quarantined numeric(14,3);
begin
  insert into public.duk_products(business_id,name,sku,base_unit)
  values(v_shop,'B45 return disposition product','B45-RETURN-DISP','piece')
  returning id into v_product;
  insert into public.duk_inventory_locations(business_id,name,location_type)
  values(v_shop,'B45 return disposition location','shop')
  returning id into v_location;
  insert into public.duk_suppliers(business_id,name)
  values(v_shop,'B45 return disposition supplier')
  returning id into v_supplier;

  perform public.duk_post_inventory_document(
    v_shop,'purchase',v_location,'B45-RETURN-STOCK-SEED',
    jsonb_build_array(jsonb_build_object('product_id',v_product,'quantity',10,'unit_cost',10)),
    v_supplier,null,null,null,current_date,'return disposition opening stock',true
  );
  v_result:=public.duk_register_expiry_lot(v_shop,v_product,v_location,'B45-RETURN-EARLY',2,current_date+10,'early lot');
  v_early_lot:=(v_result->>'lot_id')::uuid;
  v_result:=public.duk_register_expiry_lot(v_shop,v_product,v_location,'B45-RETURN-LATE',8,current_date+30,'late lot');
  v_late_lot:=(v_result->>'lot_id')::uuid;

  v_result:=public.duk_post_inventory_document(
    v_shop,'sale',v_location,'B45-RETURN-SALE',
    jsonb_build_array(jsonb_build_object('product_id',v_product,'quantity',5,'unit_price',20)),
    null,null,null,null,current_date,'sale with multi-lot FEFO trace',true
  );
  v_sale:=(v_result->>'document_id')::uuid;
  select si.id into v_sale_item from public.duk_sale_items si
    where si.business_id=v_shop and si.sale_id=v_sale and si.product_id=v_product;
  select a.id into v_early_allocation from public.duk_expiry_lot_allocations a
    where a.business_id=v_shop and a.sale_id=v_sale and a.sale_item_id=v_sale_item and a.lot_id=v_early_lot;
  select a.id into v_late_allocation from public.duk_expiry_lot_allocations a
    where a.business_id=v_shop and a.sale_id=v_sale and a.sale_item_id=v_sale_item and a.lot_id=v_late_lot;
  if v_early_allocation is null or v_late_allocation is null then
    raise exception 'Original multi-lot FEFO allocations missing';
  end if;
  if (select quantity from public.duk_expiry_lot_allocations where id=v_early_allocation)<>2
     or (select quantity from public.duk_expiry_lot_allocations where id=v_late_allocation)<>3 then
    raise exception 'Sale did not allocate earliest lot first';
  end if;

  v_result:=public.duk_post_inventory_document(
    v_shop,'sale_return',v_location,'B45-RETURN-A',
    jsonb_build_array(jsonb_build_object('product_id',v_product,'quantity',3,'unit_price',20)),
    null,v_sale,'Partial customer return A',null,current_date,'first partial return',true
  );
  v_return_a:=(v_result->>'document_id')::uuid;
  select i.id into v_return_item_a from public.duk_sales_return_items i
    where i.business_id=v_shop and i.return_id=v_return_a and i.product_id=v_product;
  if (select i.original_sale_item_id from public.duk_sales_return_items i where i.id=v_return_item_a)<>v_sale_item then
    raise exception 'Return line did not preserve original sale-item trace';
  end if;

  v_result:=public.duk_dispose_sales_return_lot(
    v_shop,v_return_item_a,v_early_allocation,1,'restock','Sealed and inspected','B45-DISP-RESTOCK',true
  );
  if not coalesce((v_result->>'success')::boolean,false) then raise exception 'Restock disposition failed: %',v_result; end if;
  v_result:=public.duk_dispose_sales_return_lot(
    v_shop,v_return_item_a,v_early_allocation,1,'restock','Sealed and inspected','B45-DISP-RESTOCK',true
  );
  if not coalesce((v_result->>'duplicate')::boolean,false) then raise exception 'Idempotent retry duplicated a restock'; end if;
  v_result:=public.duk_dispose_sales_return_lot(
    v_shop,v_return_item_a,v_early_allocation,1,'quarantine','Packaging opened; hold for review','B45-DISP-QUARANTINE',true
  );
  if not coalesce((v_result->>'success')::boolean,false) then raise exception 'Quarantine disposition failed: %',v_result; end if;
  v_result:=public.duk_dispose_sales_return_lot(
    v_shop,v_return_item_a,v_late_allocation,1,'damage','Broken seal; remove from saleable stock','B45-DISP-DAMAGE-A',true
  );
  if (v_result->>'stock_transaction_id') is null then raise exception 'Damage disposition did not post compensating stock ledger transaction'; end if;

  -- Expiry may elapse between original sale and a later customer return.
  update public.duk_expiry_lots set expires_on=current_date-1 where business_id=v_shop and id=v_late_lot;
  v_result:=public.duk_post_inventory_document(
    v_shop,'sale_return',v_location,'B45-RETURN-B',
    jsonb_build_array(jsonb_build_object('product_id',v_product,'quantity',2,'unit_price',20)),
    null,v_sale,'Second partial customer return',null,current_date,'second partial return',true
  );
  v_return_b:=(v_result->>'document_id')::uuid;
  select i.id into v_return_item_b from public.duk_sales_return_items i
    where i.business_id=v_shop and i.return_id=v_return_b and i.product_id=v_product;
  begin
    perform public.duk_dispose_sales_return_lot(
      v_shop,v_return_item_b,v_late_allocation,0.5,'restock','Expired lot must not re-enter FEFO','B45-DISP-EXPIRED-RESTOCK',true
    );
    raise exception 'Expired lot restock unexpectedly succeeded';
  exception when check_violation then null;
  end;
  v_result:=public.duk_dispose_sales_return_lot(
    v_shop,v_return_item_b,v_late_allocation,0.5,'quarantine','Expired on return; quarantine','B45-DISP-EXPIRED-QUARANTINE',true
  );
  if not coalesce((v_result->>'success')::boolean,false) then raise exception 'Expired quarantine failed'; end if;

  -- The return item still has 1.5 units outstanding, but the early lot allocation
  -- has already been fully dispositioned; this must fail on the allocation cap.
  begin
    perform public.duk_dispose_sales_return_lot(
      v_shop,v_return_item_b,v_early_allocation,0.1,'quarantine','Wrong lot capacity','B45-DISP-OVER-LOT-CAP',true
    );
    raise exception 'Cumulative disposition above original lot allocation unexpectedly succeeded';
  exception when check_violation then null;
  end;

  v_result:=public.duk_dispose_sales_return_lot(
    v_shop,v_return_item_b,v_late_allocation,1.5,'damage','Expired and damaged; write off','B45-DISP-EXPIRED-DAMAGE',true
  );
  if (v_result->>'stock_transaction_id') is null then raise exception 'Expired damage did not post stock correction'; end if;

  select x.remaining_quantity into v_early_remaining from public.duk_expiry_lots x where x.id=v_early_lot;
  select x.remaining_quantity into v_late_remaining from public.duk_expiry_lots x where x.id=v_late_lot;
  select b.quantity into v_balance from public.duk_stock_balances b
    where b.business_id=v_shop and b.product_id=v_product and b.location_id=v_location;
  select coalesce(sum(d.quantity),0) into v_disposed from public.duk_sales_return_lot_dispositions d
    where d.business_id=v_shop and d.sale_id=v_sale;
  select coalesce(sum(d.quantity),0) into v_quarantined from public.duk_sales_return_lot_dispositions d
    where d.business_id=v_shop and d.sale_id=v_sale and d.disposition='quarantine';
  if v_disposed<>5 then raise exception 'Expected 5 units dispositioned exactly once; got %',v_disposed; end if;
  if v_early_remaining<>1 or v_late_remaining<>5 then
    raise exception 'Restock/FEFO lot balance mismatch: early %, late %',v_early_remaining,v_late_remaining;
  end if;
  if v_quarantined<>1.5 then raise exception 'Expected 1.5 quarantined units, got %',v_quarantined; end if;
  if v_balance<>v_early_remaining+v_late_remaining+v_quarantined then
    raise exception 'Aggregate stock does not reconcile to lot stock plus quarantine: balance %, lots %, quarantine %',
      v_balance,v_early_remaining+v_late_remaining,v_quarantined;
  end if;

  begin
    perform public.duk_dispose_sales_return_lot(
      v_shop,v_return_item_b,v_late_allocation,0.001,'quarantine','Over return line','B45-DISP-OVER-RETURN',true
    );
    raise exception 'Disposition above posted return line quantity unexpectedly succeeded';
  exception when check_violation then null;
  end;
  begin
    perform public.duk_dispose_sales_return_lot(
      v_shop,v_return_item_b,v_late_allocation,0.1,'quarantine','No owner confirmation','B45-DISP-NO-CONFIRM',false
    );
    raise exception 'Unconfirmed disposition unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.duk_dispose_sales_return_lot(
      v_shop,v_return_item_b,gen_random_uuid(),0.1,'quarantine','Wrong allocation','B45-DISP-WRONG-LOT',true
    );
    raise exception 'Wrong allocation unexpectedly succeeded';
  exception when sqlstate '22023' then null;
  end;
  begin
    update public.duk_sales_return_lot_dispositions set reason='tampered'
    where business_id=v_shop and id=(select d.id from public.duk_sales_return_lot_dispositions d where d.business_id=v_shop limit 1);
    raise exception 'Disposition audit was mutable';
  exception when sqlstate '55000' then null;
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
