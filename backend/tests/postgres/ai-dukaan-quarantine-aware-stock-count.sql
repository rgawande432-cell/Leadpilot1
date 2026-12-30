-- Quarantine-aware physical count integration. Disposable PostgreSQL only.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $test$
#variable_conflict use_variable
declare
 shop uuid:='22222222-2222-4222-8222-222222222222';
 product_id uuid; location_id uuid; supplier_id uuid; sale_id uuid; return_id uuid; return_item_id uuid; allocation_id uuid; lot_id uuid; disposition_id uuid;
 result jsonb; gross numeric; lot_qty numeric; quarantine numeric; disposition_count integer; resolution_count integer;
begin
 insert into public.duk_products(business_id,name,sku,base_unit) values(shop,'Quarantine count integration','QC-COUNT-01','piece') returning id into product_id;
 insert into public.duk_inventory_locations(business_id,name,location_type) values(shop,'Quarantine count location','shop') returning id into location_id;
 insert into public.duk_suppliers(business_id,name) values(shop,'Quarantine count supplier') returning id into supplier_id;
 result:=public.duk_post_inventory_document(shop,'purchase',location_id,'QC-COUNT-SEED',jsonb_build_array(jsonb_build_object('product_id',product_id,'quantity',10,'unit_cost',1)),supplier_id,null,null,null,current_date,'count test seed',true);
 result:=public.duk_register_expiry_lot(shop,product_id,location_id,'QC-COUNT-LOT',10,current_date+90,'count test lot');
 select x.id into lot_id from public.duk_expiry_lots x where x.business_id=shop and x.lot_code='QC-COUNT-LOT';
 result:=public.duk_post_inventory_document(shop,'sale',location_id,'QC-COUNT-SALE',jsonb_build_array(jsonb_build_object('product_id',product_id,'quantity',2,'unit_price',2)),null,null,null,null,current_date,'count test sale',true);
 sale_id:=(result->>'document_id')::uuid;
 select a.id into allocation_id from public.duk_expiry_lot_allocations a where a.business_id=shop and a.sale_id=sale_id and a.product_id=product_id;
 result:=public.duk_post_inventory_document(shop,'sale_return',location_id,'QC-COUNT-RETURN',jsonb_build_array(jsonb_build_object('product_id',product_id,'quantity',1,'unit_price',2)),null,sale_id,'count quarantine return',null,current_date,'count return',true);
 return_id:=(result->>'document_id')::uuid;
 select i.id into return_item_id from public.duk_sales_return_items i where i.business_id=shop and i.return_id=return_id;
 result:=public.duk_dispose_sales_return_lot(shop,return_item_id,allocation_id,1,'quarantine','count test quarantine','QC-COUNT-DISP-01',true);
 select d.id into disposition_id from public.duk_sales_return_lot_dispositions d where d.business_id=shop and d.idempotency_key='QC-COUNT-DISP-01';
 select b.quantity into gross from public.duk_stock_balances b where b.business_id=shop and b.product_id=product_id and b.location_id=location_id;
 select x.remaining_quantity into lot_qty from public.duk_expiry_lots x where x.business_id=shop and x.id=lot_id;
 quarantine:=1;
 if gross<>9 or lot_qty<>8 then raise exception 'Unexpected initial gross/lot quantities: gross %, lot %',gross,lot_qty; end if;

 result:=public.duk_post_stock_count_quarantine_aware(shop,location_id,product_id,9,1,7.5,lot_id,8,'QC-COUNT-POST-01',true);
 if not coalesce((result->>'success')::boolean,false) then raise exception 'Quarantine-aware lot count failed: %',result; end if;
 result:=public.duk_post_stock_count_quarantine_aware(shop,location_id,product_id,9,1,7.5,lot_id,8,'QC-COUNT-POST-01',true);
 if not coalesce((result->>'duplicate')::boolean,false) then raise exception 'Stock count retry was not idempotent'; end if;

 select b.quantity into gross from public.duk_stock_balances b where b.business_id=shop and b.product_id=product_id and b.location_id=location_id;
 select x.remaining_quantity into lot_qty from public.duk_expiry_lots x where x.business_id=shop and x.id=lot_id;
 select coalesce(sum(greatest(d.quantity-coalesce(r.qty,0),0)),0) into quarantine
 from public.duk_sales_return_lot_dispositions d left join lateral (
  select sum(x.quantity) qty from public.duk_sales_return_quarantine_resolutions x where x.business_id=d.business_id and x.disposition_id=d.id
 ) r on true where d.business_id=shop and d.product_id=product_id and d.location_id=location_id and d.disposition='quarantine';
 select count(*) into disposition_count from public.duk_sales_return_lot_dispositions d where d.business_id=shop and d.id=disposition_id;
 select count(*) into resolution_count from public.duk_sales_return_quarantine_resolutions r where r.business_id=shop and r.disposition_id=disposition_id;
 if gross<>8.5 or lot_qty<>7.5 or quarantine<>1 or disposition_count<>1 or resolution_count<>0 then
  raise exception 'Count changed quarantine or failed reconciliation: gross %, lot %, quarantine %, decisions %, resolutions %',gross,lot_qty,quarantine,disposition_count,resolution_count;
 end if;
 if gross<>lot_qty+quarantine then raise exception 'Gross ledger does not reconcile to saleable lot plus quarantine'; end if;

 begin
  perform public.duk_post_inventory_document(shop,'adjustment',location_id,'QC-COUNT-MANUAL-ADJ',
   jsonb_build_array(jsonb_build_object('product_id',product_id,'quantity_delta',-0.5)),
   null,null,'Generic adjustment must not mutate expiry lots',null,current_date,'',true);
  raise exception 'Generic manual adjustment unexpectedly changed expiry-tracked stock';
 exception when check_violation then null;
 end;
 begin
  perform public.duk_post_stock_count_quarantine_aware(shop,location_id,product_id,8.5,1,7, null,null,'QC-COUNT-AGGREGATE',true);
  raise exception 'Aggregate count of expiry-tracked stock unexpectedly succeeded';
 exception when check_violation then null;
 end;
 begin
  perform public.duk_post_stock_count_quarantine_aware(shop,location_id,product_id,8.5,1,9.001,lot_id,7.5,'QC-COUNT-OVER-CAP',true);
  raise exception 'Lot count above received less quarantine unexpectedly succeeded';
 exception when check_violation then null;
 end;
 result:=public.duk_post_stock_count_quarantine_aware(shop,location_id,product_id,8.5,0,7,lot_id,7.5,'QC-COUNT-STALE-Q',true);
 if not coalesce((result->>'conflict')::boolean,false) then raise exception 'Stale quarantine snapshot was not rejected'; end if;
 begin
  perform public.duk_post_stock_count_quarantine_aware(shop,location_id,product_id,8.5,1,7,lot_id,7.5,'QC-COUNT-NO-CONFIRM',false);
  raise exception 'Unconfirmed stock count unexpectedly succeeded';
 exception when insufficient_privilege then null;
 end;
end
$test$;
reset role;
set local role service_role;
do $direct_guard$
declare v_product uuid; v_location uuid;
begin
 select p.id into v_product from public.duk_products p where p.business_id='22222222-2222-4222-8222-222222222222' and p.sku='QC-COUNT-01';
 select l.id into v_location from public.duk_inventory_locations l where l.business_id='22222222-2222-4222-8222-222222222222' and l.name='Quarantine count location';
 begin
  perform public.duk_post_stock_transaction('22222222-2222-4222-8222-222222222222',v_location,'QC-COUNT-DIRECT-ADJ','manual_adjustment',
   jsonb_build_array(jsonb_build_object('product_id',v_product,'quantity_delta',-0.5)));
  raise exception 'Direct stock transaction unexpectedly adjusted expiry-tracked stock';
 exception when check_violation then null;
 end;
end
$direct_guard$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
do $tenant$
begin
 if exists(select 1 from public.duk_stock_count_operations where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='QC-COUNT-POST-01') then
  raise exception 'Foreign owner can read another business stock count operation';
 end if;
 begin
  perform public.duk_post_stock_count_quarantine_aware('22222222-2222-4222-8222-222222222222',gen_random_uuid(),gen_random_uuid(),0,0,0,null,null,'QC-COUNT-FOREIGN',true);
  raise exception 'Foreign owner posted quarantine-aware stock count';
 exception when insufficient_privilege then null;
 end;
end
$tenant$;
rollback;
