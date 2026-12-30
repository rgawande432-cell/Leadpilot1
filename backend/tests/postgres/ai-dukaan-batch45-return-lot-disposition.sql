-- Returned expiry-lot disposition integration. Disposable PostgreSQL only.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $setup$
declare
  v_shop uuid:='22222222-2222-4222-8222-222222222222';
  v_product uuid;
  v_location uuid;
  v_supplier uuid;
  v_result jsonb;
  v_sale uuid;
  v_sale_item uuid;
  v_early_allocation uuid;
  v_late_allocation uuid;
  v_return uuid;
  v_return_item uuid;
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
  v_result:=public.duk_register_expiry_lot(v_shop,v_product,v_location,'B45-RETURN-LATE',8,current_date+30,'late lot');

  v_result:=public.duk_post_inventory_document(
    v_shop,'sale',v_location,'B45-RETURN-SALE',
    jsonb_build_array(jsonb_build_object('product_id',v_product,'quantity',5,'unit_price',20)),
    null,null,null,null,current_date,'sale with multi-lot FEFO trace',true
  );
  v_sale:=(v_result->>'document_id')::uuid;
  select si.id into v_sale_item from public.duk_sale_items si
    where si.business_id=v_shop and si.sale_id=v_sale and si.product_id=v_product;
  select a.id into v_early_allocation from public.duk_expiry_lot_allocations a
    join public.duk_expiry_lots x on x.business_id=a.business_id and x.id=a.lot_id
    where a.business_id=v_shop and a.sale_id=v_sale and a.sale_item_id=v_sale_item and x.lot_code='B45-RETURN-EARLY';
  select a.id into v_late_allocation from public.duk_expiry_lot_allocations a
    join public.duk_expiry_lots x on x.business_id=a.business_id and x.id=a.lot_id
    where a.business_id=v_shop and a.sale_id=v_sale and a.sale_item_id=v_sale_item and x.lot_code='B45-RETURN-LATE';
  if v_early_allocation is null or v_late_allocation is null then raise exception 'Original multi-lot FEFO allocations missing'; end if;
  if (select a.quantity from public.duk_expiry_lot_allocations a where a.id=v_early_allocation)<>2
     or (select a.quantity from public.duk_expiry_lot_allocations a where a.id=v_late_allocation)<>3 then
    raise exception 'Sale did not allocate earliest lot first';
  end if;

  v_result:=public.duk_post_inventory_document(
    v_shop,'sale_return',(select l.id from public.duk_inventory_locations l where l.business_id=v_shop and l.name='B45 return disposition location'),
    'B45-RETURN-A',jsonb_build_array(jsonb_build_object('product_id',v_product,'quantity',3,'unit_price',20)),
    null,v_sale,'Partial customer return A',null,current_date,'first partial return',true
  );
  v_return:=(v_result->>'document_id')::uuid;
  select i.id into v_return_item from public.duk_sales_return_items i
    where i.business_id=v_shop and i.return_id=v_return and i.product_id=v_product;
  if (select i.original_sale_item_id from public.duk_sales_return_items i where i.id=v_return_item)<>v_sale_item then
    raise exception 'Return line did not preserve original sale-item trace';
  end if;

  v_result:=public.duk_dispose_sales_return_lot(
    v_shop,v_return_item,v_early_allocation,1,'restock','Sealed and inspected','B45-DISP-RESTOCK',true
  );
  if not coalesce((v_result->>'success')::boolean,false) then raise exception 'Restock disposition failed: %',v_result; end if;
  v_result:=public.duk_dispose_sales_return_lot(
    v_shop,v_return_item,v_early_allocation,1,'restock','Sealed and inspected','B45-DISP-RESTOCK',true
  );
  if not coalesce((v_result->>'duplicate')::boolean,false) then raise exception 'Idempotent retry duplicated a restock'; end if;
  v_result:=public.duk_dispose_sales_return_lot(
    v_shop,v_return_item,v_early_allocation,1,'quarantine','Packaging opened; hold for review','B45-DISP-QUARANTINE',true
  );
  if not coalesce((v_result->>'success')::boolean,false) then raise exception 'Quarantine disposition failed: %',v_result; end if;
  v_result:=public.duk_dispose_sales_return_lot(
    v_shop,v_return_item,v_late_allocation,1,'damage','Broken seal; remove from saleable stock','B45-DISP-DAMAGE-A',true
  );
  if (v_result->>'stock_transaction_id') is null then raise exception 'Damage disposition did not post compensating stock ledger transaction'; end if;
end;
$setup$;

-- Simulate the calendar moving past the original lot's expiry after sale but before return.
reset role;
set local role service_role;
update public.duk_expiry_lots x set expires_on=current_date-1
where x.business_id='22222222-2222-4222-8222-222222222222' and x.lot_code='B45-RETURN-LATE';
reset role;
set local role authenticated;

do $verify$
declare
  v_shop uuid:='22222222-2222-4222-8222-222222222222';
  v_product uuid;
  v_location uuid;
  v_sale uuid;
  v_early_allocation uuid;
  v_late_allocation uuid;
  v_return uuid;
  v_return_item uuid;
  v_result jsonb;
  v_balance numeric(14,3);
  v_early_remaining numeric(14,3);
  v_late_remaining numeric(14,3);
  v_disposed numeric(14,3);
  v_quarantined numeric(14,3);
begin
  select p.id into v_product from public.duk_products p where p.business_id=v_shop and p.sku='B45-RETURN-DISP';
  select l.id into v_location from public.duk_inventory_locations l where l.business_id=v_shop and l.name='B45 return disposition location';
  select s.id into v_sale from public.duk_sales s where s.business_id=v_shop and s.idempotency_key='B45-RETURN-SALE';
  select a.id into v_early_allocation from public.duk_expiry_lot_allocations a
    join public.duk_expiry_lots x on x.business_id=a.business_id and x.id=a.lot_id
    where a.business_id=v_shop and a.sale_id=v_sale and x.lot_code='B45-RETURN-EARLY';
  select a.id into v_late_allocation from public.duk_expiry_lot_allocations a
    join public.duk_expiry_lots x on x.business_id=a.business_id and x.id=a.lot_id
    where a.business_id=v_shop and a.sale_id=v_sale and x.lot_code='B45-RETURN-LATE';

  v_result:=public.duk_post_inventory_document(
    v_shop,'sale_return',v_location,'B45-RETURN-B',
    jsonb_build_array(jsonb_build_object('product_id',v_product,'quantity',2,'unit_price',20)),
    null,v_sale,'Second partial customer return',null,current_date,'second partial return',true
  );
  v_return:=(v_result->>'document_id')::uuid;
  select i.id into v_return_item from public.duk_sales_return_items i
    where i.business_id=v_shop and i.return_id=v_return and i.product_id=v_product;

  begin
    perform public.duk_dispose_sales_return_lot(
      v_shop,v_return_item,v_late_allocation,0.5,'restock','Expired lot must not re-enter FEFO','B45-DISP-EXPIRED-RESTOCK',true
    );
    raise exception 'Expired lot restock unexpectedly succeeded';
  exception when check_violation then null;
  end;
  v_result:=public.duk_dispose_sales_return_lot(
    v_shop,v_return_item,v_late_allocation,0.5,'quarantine','Expired on return; quarantine','B45-DISP-EXPIRED-QUARANTINE',true
  );
  if not coalesce((v_result->>'success')::boolean,false) then raise exception 'Expired quarantine failed'; end if;

  -- The return item still has 1.5 units outstanding, but the early lot allocation
  -- has already been fully dispositioned; this must fail on the allocation cap.
  begin
    perform public.duk_dispose_sales_return_lot(
      v_shop,v_return_item,v_early_allocation,0.1,'quarantine','Wrong lot capacity','B45-DISP-OVER-LOT-CAP',true
    );
    raise exception 'Cumulative disposition above original lot allocation unexpectedly succeeded';
  exception when check_violation then null;
  end;

  v_result:=public.duk_dispose_sales_return_lot(
    v_shop,v_return_item,v_late_allocation,1.5,'damage','Expired and damaged; write off','B45-DISP-EXPIRED-DAMAGE',true
  );
  if (v_result->>'stock_transaction_id') is null then raise exception 'Expired damage did not post stock correction'; end if;

  select x.remaining_quantity into v_early_remaining from public.duk_expiry_lots x where x.business_id=v_shop and x.lot_code='B45-RETURN-EARLY';
  select x.remaining_quantity into v_late_remaining from public.duk_expiry_lots x where x.business_id=v_shop and x.lot_code='B45-RETURN-LATE';
  select b.quantity into v_balance from public.duk_stock_balances b where b.business_id=v_shop and b.product_id=v_product and b.location_id=v_location;
  select coalesce(sum(d.quantity),0) into v_disposed from public.duk_sales_return_lot_dispositions d where d.business_id=v_shop and d.sale_id=v_sale;
  select coalesce(sum(d.quantity),0) into v_quarantined from public.duk_sales_return_lot_dispositions d where d.business_id=v_shop and d.sale_id=v_sale and d.disposition='quarantine';
  if v_disposed<>5 then raise exception 'Expected 5 units dispositioned exactly once; got %',v_disposed; end if;
  if v_early_remaining<>1 or v_late_remaining<>5 then raise exception 'Restock/FEFO lot balance mismatch: early %, late %',v_early_remaining,v_late_remaining; end if;
  if v_quarantined<>1.5 then raise exception 'Expected 1.5 quarantined units, got %',v_quarantined; end if;
  if v_balance<>v_early_remaining+v_late_remaining+v_quarantined then
    raise exception 'Aggregate stock does not reconcile to lot stock plus quarantine: balance %, lots %, quarantine %',
      v_balance,v_early_remaining+v_late_remaining,v_quarantined;
  end if;

  begin
    perform public.duk_dispose_sales_return_lot(
      v_shop,v_return_item,v_late_allocation,0.001,'quarantine','Over return line','B45-DISP-OVER-RETURN',true
    );
    raise exception 'Disposition above posted return line quantity unexpectedly succeeded';
  exception when check_violation then null;
  end;
  begin
    perform public.duk_dispose_sales_return_lot(
      v_shop,v_return_item,v_late_allocation,0.1,'quarantine','No owner confirmation','B45-DISP-NO-CONFIRM',false
    );
    raise exception 'Unconfirmed disposition unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.duk_dispose_sales_return_lot(
      v_shop,v_return_item,gen_random_uuid(),0.1,'quarantine','Wrong allocation','B45-DISP-WRONG-LOT',true
    );
    raise exception 'Wrong allocation unexpectedly succeeded';
  exception when sqlstate '22023' then null;
  end;
end;
$verify$;

reset role;
set local role service_role;
do $immutable$
declare v_id uuid;
begin
 select d.id into v_id from public.duk_sales_return_lot_dispositions d
 where d.business_id='22222222-2222-4222-8222-222222222222' limit 1;
 begin
  update public.duk_sales_return_lot_dispositions set reason='tampered' where id=v_id;
  raise exception 'Disposition audit was mutable';
 exception when sqlstate '55000' then null;
 end;
end;
$immutable$;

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

-- Resolution events are separate append-only records; the original quarantine row remains untouched.
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
do $resolution$
declare
 v_shop uuid:='22222222-2222-4222-8222-222222222222';
 v_quarantine_id uuid;
 v_expired_quarantine_id uuid;
 v_result jsonb;
 v_lot_before numeric(14,3);
 v_lot_after numeric(14,3);
 v_balance_before numeric(14,3);
 v_balance_after numeric(14,3);
 v_original_reason text;
begin
 select d.id,d.reason into v_quarantine_id,v_original_reason
 from public.duk_sales_return_lot_dispositions d
 where d.business_id=v_shop and d.idempotency_key='B45-DISP-QUARANTINE';
 select remaining_quantity into v_lot_before from public.duk_expiry_lots
 where business_id=v_shop and lot_code='B45-RETURN-EARLY';
 select quantity into v_balance_before from public.duk_stock_balances
 where business_id=v_shop and product_id=(select id from public.duk_products where business_id=v_shop and sku='B45-RETURN-DISP')
 and location_id=(select id from public.duk_inventory_locations where business_id=v_shop and name='B45 return disposition location');

 v_result:=public.duk_resolve_sales_return_quarantine(v_shop,v_quarantine_id,0.5,'release',
  'Owner inspected seal; safe to sell','B45-RESOLVE-RELEASE-01',true);
 if not coalesce((v_result->>'success')::boolean,false) then raise exception 'Quarantine release failed: %',v_result; end if;
 v_result:=public.duk_resolve_sales_return_quarantine(v_shop,v_quarantine_id,0.5,'writeoff',
  'Remaining unit failed quality check','B45-RESOLVE-WRITEOFF-01',true);
 if (v_result->>'stock_transaction_id') is null then raise exception 'Quarantine write-off did not post compensating ledger transaction'; end if;
 v_result:=public.duk_resolve_sales_return_quarantine(v_shop,v_quarantine_id,0.5,'release',
  'Owner inspected seal; safe to sell','B45-RESOLVE-RELEASE-01',true);
 if not coalesce((v_result->>'duplicate')::boolean,false) then raise exception 'Resolution retry was not idempotent'; end if;
 select remaining_quantity into v_lot_after from public.duk_expiry_lots
 where business_id=v_shop and lot_code='B45-RETURN-EARLY';
 select quantity into v_balance_after from public.duk_stock_balances
 where business_id=v_shop and product_id=(select id from public.duk_products where business_id=v_shop and sku='B45-RETURN-DISP')
 and location_id=(select id from public.duk_inventory_locations where business_id=v_shop and name='B45 return disposition location');
 if v_lot_after<>v_lot_before+0.5 then raise exception 'Release did not restore only the original FEFO lot'; end if;
 if v_balance_after<>v_balance_before-0.5 then raise exception 'Write-off did not reduce aggregate stock exactly once'; end if;
 if (select reason from public.duk_sales_return_lot_dispositions where id=v_quarantine_id)<>v_original_reason then
  raise exception 'Original quarantine decision was modified by resolution';
 end if;
 if (select count(*) from public.duk_sales_return_quarantine_resolutions where disposition_id=v_quarantine_id)<>2 then
  raise exception 'Expected separate release and write-off resolution events';
 end if;

 select d.id into v_expired_quarantine_id
 from public.duk_sales_return_lot_dispositions d
 where d.business_id=v_shop and d.idempotency_key='B45-DISP-EXPIRED-QUARANTINE';
 begin
  perform public.duk_resolve_sales_return_quarantine(v_shop,v_expired_quarantine_id,0.25,'release',
   'must remain expired','B45-RESOLVE-EXPIRED-RELEASE',true);
  raise exception 'Expired quarantine unexpectedly released to FEFO';
 exception when check_violation then null;
 end;
 v_result:=public.duk_resolve_sales_return_quarantine(v_shop,v_expired_quarantine_id,0.5,'writeoff',
  'Expired stock written off','B45-RESOLVE-EXPIRED-WRITEOFF',true);
 if (v_result->>'stock_transaction_id') is null then raise exception 'Expired quarantine write-off missing stock ledger transaction'; end if;
 begin
  perform public.duk_resolve_sales_return_quarantine(v_shop,v_quarantine_id,0.001,'release',
   'over resolution cap','B45-RESOLVE-OVER-CAP',true);
  raise exception 'Resolution exceeded original quarantine quantity';
 exception when check_violation then null;
 end;
 begin
  perform public.duk_resolve_sales_return_quarantine(v_shop,v_quarantine_id,0.1,'release',
   'no confirmation','B45-RESOLVE-NO-CONFIRM',false);
  raise exception 'Unconfirmed quarantine resolution unexpectedly succeeded';
 exception when insufficient_privilege then null;
 end;
end;
$resolution$;

reset role;
set local role service_role;
do $resolution_immutable$
declare v_id uuid;
begin
 select id into v_id from public.duk_sales_return_quarantine_resolutions limit 1;
 begin
  update public.duk_sales_return_quarantine_resolutions set reason='tampered' where id=v_id;
  raise exception 'Quarantine resolution audit was mutable';
 exception when sqlstate '55000' then null;
 end;
end;
$resolution_immutable$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
do $resolution_tenant$
begin
 if exists(select 1 from public.duk_sales_return_quarantine_resolutions where business_id='22222222-2222-4222-8222-222222222222') then
  raise exception 'Foreign owner can read quarantine resolution history';
 end if;
 begin
  perform public.duk_resolve_sales_return_quarantine('22222222-2222-4222-8222-222222222222',gen_random_uuid(),1,'writeoff','foreign owner','B45-RESOLVE-FOREIGN',true);
  raise exception 'Foreign owner resolved quarantine';
 exception when insufficient_privilege then null;
 end;
end;
$resolution_tenant$;
rollback;
