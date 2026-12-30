-- Integrated stock operation and FEFO edge cases. Disposable PostgreSQL 17 CI only.
\set ON_ERROR_STOP on
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $stock_ops$
declare
 b uuid:='22222222-2222-4222-8222-222222222222';
 p uuid:=gen_random_uuid(); src uuid:=gen_random_uuid(); dst uuid:=gen_random_uuid(); sup uuid:=gen_random_uuid();
 r jsonb; q_src numeric(14,3); q_dst numeric(14,3); ledger_src numeric(14,3); ledger_dst numeric(14,3); before_count integer; after_count integer;
begin
 insert into public.duk_products(id,business_id,name,base_unit) values(p,b,'CI integrated transfer-count-adjustment','bag');
 insert into public.duk_inventory_locations(id,business_id,name) values(src,b,'CI source'),(dst,b,'CI destination');
 insert into public.duk_suppliers(id,business_id,name) values(sup,b,'CI stock ops supplier');
 r:=public.duk_post_inventory_document(b,'purchase',src,'CI-STOCK-OPS-OPEN-001',
  jsonb_build_array(jsonb_build_object('product_id',p,'quantity',10,'unit_cost',3)),sup,null,null,null,current_date,'synthetic opening quantity',true);
 if not coalesce((r->>'success')::boolean,false) then raise exception 'Opening stock seed failed: %',r; end if;
 r:=public.duk_post_stock_transfer(b,src,dst,'CI-STOCK-OPS-XFER-001',
  jsonb_build_array(jsonb_build_object('product_id',p,'quantity',4)),true);
 if not coalesce((r->>'success')::boolean,false) then raise exception 'Transfer failed: %',r; end if;
 if not coalesce((public.duk_post_stock_transfer(b,src,dst,'CI-STOCK-OPS-XFER-001',
  jsonb_build_array(jsonb_build_object('product_id',p,'quantity',4)),true)->>'duplicate')::boolean,false)
 then raise exception 'Transfer retry was not idempotent'; end if;
 r:=public.duk_post_inventory_document(b,'adjustment',src,'CI-STOCK-OPS-ADJ-001',
  jsonb_build_array(jsonb_build_object('product_id',p,'quantity_delta',-1)),null,null,'Damaged bag',null,current_date,'synthetic adjustment',true);
 if not coalesce((r->>'success')::boolean,false) then raise exception 'Adjustment failed: %',r; end if;
 r:=public.duk_post_stock_count(b,src,p,5,6,'CI-STOCK-OPS-COUNT-001',true);
 if not coalesce((r->>'success')::boolean,false) then raise exception 'Physical count failed: %',r; end if;
 if not coalesce((public.duk_post_stock_count(b,src,p,5,6,'CI-STOCK-OPS-COUNT-001',true)->>'duplicate')::boolean,false)
 then raise exception 'Stock count retry was not idempotent'; end if;

 select count(*) into before_count from public.duk_stock_movements
  where business_id=b and product_id=p and location_id=src;
 r:=public.duk_post_stock_count(b,src,p,5,8,'CI-STOCK-OPS-STALE-001',true);
 if not coalesce((r->>'conflict')::boolean,false) or (r->>'current_quantity')::numeric<>6 then
  raise exception 'Stale count did not fail closed with current quantity 6: %',r;
 end if;
 select count(*) into after_count from public.duk_stock_movements
  where business_id=b and product_id=p and location_id=src;
 if after_count<>before_count then raise exception 'Stale count wrote a stock movement'; end if;

 r:=public.duk_post_stock_count(b,src,p,6,6,'CI-STOCK-OPS-NOCHANGE-001',true);
 if not coalesce((r->>'no_change')::boolean,false) then raise exception 'No-op count did not return no_change: %',r; end if;
 if not coalesce((public.duk_post_stock_count(b,src,p,6,6,'CI-STOCK-OPS-NOCHANGE-001',true)->>'duplicate')::boolean,false) then
  raise exception 'No-op count retry was not idempotent';
 end if;
 select count(*) into after_count from public.duk_stock_movements
  where business_id=b and product_id=p and location_id=src;
 if after_count<>before_count then raise exception 'No-op count wrote a stock movement'; end if;

 begin
  perform public.duk_post_stock_count(b,src,p,5,7,'CI-STOCK-OPS-COUNT-001',true);
  raise exception 'Stock count idempotency key accepted a changed payload';
 exception when invalid_parameter_value then null;
 end;
 select quantity into q_src from public.duk_stock_balances where business_id=b and product_id=p and location_id=src;
 select quantity into q_dst from public.duk_stock_balances where business_id=b and product_id=p and location_id=dst;
 select coalesce(sum(quantity_delta),0) into ledger_src from public.duk_stock_movements where business_id=b and product_id=p and location_id=src;
 select coalesce(sum(quantity_delta),0) into ledger_dst from public.duk_stock_movements where business_id=b and product_id=p and location_id=dst;
 if q_src<>6 or q_dst<>4 or ledger_src<>6 or ledger_dst<>4 then
  raise exception 'Count/transfer/adjustment close mismatch: source %, %, destination %, %',q_src,ledger_src,q_dst,ledger_dst;
 end if;
 if (select count(*) from public.duk_stock_transfer_events e join public.duk_stock_transfers t on t.business_id=e.business_id and t.id=e.transfer_id where t.idempotency_key='CI-STOCK-OPS-XFER-001')<>1 then
  raise exception 'Transfer audit event count is not exactly one';
 end if;
 if (select count(*) from public.duk_stock_adjustment_events e join public.duk_stock_adjustments a on a.business_id=e.business_id and a.id=e.adjustment_id where a.idempotency_key='CI-STOCK-OPS-ADJ-001')<>1 then
  raise exception 'Adjustment audit event count is not exactly one';
 end if;
 if (select count(*) from public.duk_stock_count_operations where business_id=b and idempotency_key='CI-STOCK-OPS-COUNT-001')<>1 then
  raise exception 'Stock count operation was duplicated';
 end if;
end
$stock_ops$;
do $fefo_edges$
declare
 b uuid:='22222222-2222-4222-8222-222222222222';
 p uuid:=gen_random_uuid(); loc uuid:=gen_random_uuid(); sup uuid:=gen_random_uuid();
 r jsonb; v_sale uuid; allocated_expired numeric(14,3); allocated_today numeric(14,3); allocated_future numeric(14,3);
 remaining_today numeric(14,3); remaining_future numeric(14,3); before_count integer; after_count integer;
begin
 insert into public.duk_products(id,business_id,name,base_unit) values(p,b,'CI FEFO boundary product','piece');
 insert into public.duk_inventory_locations(id,business_id,name) values(loc,b,'CI FEFO location');
 insert into public.duk_suppliers(id,business_id,name) values(sup,b,'CI FEFO supplier');
 r:=public.duk_post_inventory_document(b,'purchase',loc,'CI-FEFO-STOCK-001',
  jsonb_build_array(jsonb_build_object('product_id',p,'quantity',10,'unit_cost',1)),sup,null,null,null,current_date,'stock for lot boundary test',true);
 if not coalesce((r->>'success')::boolean,false) then raise exception 'FEFO stock seed failed: %',r; end if;
 perform public.duk_register_expiry_lot(b,p,loc,'CI-LOT-EXPIRED',5,current_date-1,'expired must not be picked');
 perform public.duk_register_expiry_lot(b,p,loc,'CI-LOT-TODAY',2,current_date,'expiry date boundary is eligible');
 perform public.duk_register_expiry_lot(b,p,loc,'CI-LOT-FUTURE',3,current_date+1,'next eligible lot');
 r:=public.duk_post_inventory_document(b,'sale',loc,'CI-FEFO-SALE-001',
  jsonb_build_array(jsonb_build_object('product_id',p,'quantity',4,'unit_price',2)),null,null,null,'CI-FEFO-INV-001',current_date,'FEFO boundary sale',true);
 v_sale:=(r->>'document_id')::uuid;
 if v_sale is null then raise exception 'FEFO boundary sale failed: %',r; end if;
 select coalesce(sum(a.quantity),0) into allocated_expired from public.duk_expiry_lot_allocations a where a.business_id=b and a.sale_id=v_sale and a.lot_code='CI-LOT-EXPIRED';
 select coalesce(sum(a.quantity),0) into allocated_today from public.duk_expiry_lot_allocations a where a.business_id=b and a.sale_id=v_sale and a.lot_code='CI-LOT-TODAY';
 select coalesce(sum(a.quantity),0) into allocated_future from public.duk_expiry_lot_allocations a where a.business_id=b and a.sale_id=v_sale and a.lot_code='CI-LOT-FUTURE';
 if allocated_expired<>0 or allocated_today<>2 or allocated_future<>2 then raise exception 'FEFO boundary allocation incorrect: expired %, today %, future %',allocated_expired,allocated_today,allocated_future; end if;
 select remaining_quantity into remaining_today from public.duk_expiry_lots where business_id=b and product_id=p and location_id=loc and lot_code='CI-LOT-TODAY';
 select remaining_quantity into remaining_future from public.duk_expiry_lots where business_id=b and product_id=p and location_id=loc and lot_code='CI-LOT-FUTURE';
 if remaining_today<>0 or remaining_future<>1 then raise exception 'FEFO lot remaining quantities incorrect'; end if;
 select count(*) into before_count from public.duk_sales s where s.business_id=b and s.idempotency_key='CI-FEFO-INSUFFICIENT-001';
 begin
  perform public.duk_post_inventory_document(b,'sale',loc,'CI-FEFO-INSUFFICIENT-001',
   jsonb_build_array(jsonb_build_object('product_id',p,'quantity',2,'unit_price',2)),null,null,null,'CI-FEFO-INV-002',current_date,'must roll back when eligible lots insufficient',true);
  raise exception 'Sale consumed stock despite insufficient non-expired lots';
 exception when check_violation then null;
 end;
 select count(*) into after_count from public.duk_sales s where s.business_id=b and s.idempotency_key='CI-FEFO-INSUFFICIENT-001';
 if after_count<>before_count then raise exception 'Failed FEFO sale left a sale header behind'; end if;
 select remaining_quantity into remaining_future from public.duk_expiry_lots where business_id=b and product_id=p and location_id=loc and lot_code='CI-LOT-FUTURE';
 if remaining_future<>1 then raise exception 'Failed FEFO sale partially consumed a lot'; end if;
end
$fefo_edges$;

-- Equal-expiry lots use created_at then UUID as deterministic tie-breakers.
do $fefo_equal_expiry$
declare
 b uuid:='22222222-2222-4222-8222-222222222222';
 p uuid:=gen_random_uuid(); loc uuid:=gen_random_uuid(); sup uuid:=gen_random_uuid();
 r jsonb; v_sale uuid; v_allocated uuid; v_first uuid:='a1010000-0000-4000-8000-000000000001';
 v_second uuid:='a1020000-0000-4000-8000-000000000001';
begin
 insert into public.duk_products(id,business_id,name,base_unit) values(p,b,'CI FEFO equal-expiry product','piece');
 insert into public.duk_inventory_locations(id,business_id,name) values(loc,b,'CI FEFO equal-expiry location');
 insert into public.duk_suppliers(id,business_id,name) values(sup,b,'CI FEFO equal-expiry supplier');
 r:=public.duk_post_inventory_document(b,'purchase',loc,'CI-FEFO-EQUAL-SEED-001',
  jsonb_build_array(jsonb_build_object('product_id',p,'quantity',2,'unit_cost',1)),
  sup,null,null,null,current_date,'equal-expiry seed',true);
 if not coalesce((r->>'success')::boolean,false) then raise exception 'Equal-expiry seed failed: %',r; end if;
 insert into public.duk_expiry_lots(id,business_id,product_id,location_id,lot_code,
  received_quantity,remaining_quantity,expires_on,notes,created_by,created_at)
 values
  (v_second,b,p,loc,'CI-EQUAL-SECOND',1,1,current_date+7,'same timestamp second UUID','11111111-1111-4111-8111-111111111111','2026-01-01 00:00:00+00'),
  (v_first,b,p,loc,'CI-EQUAL-FIRST',1,1,current_date+7,'same timestamp first UUID','11111111-1111-4111-8111-111111111111','2026-01-01 00:00:00+00');
 r:=public.duk_post_inventory_document(b,'sale',loc,'CI-FEFO-EQUAL-SALE-001',
  jsonb_build_array(jsonb_build_object('product_id',p,'quantity',1,'unit_price',2)),
  null,null,null,'CI-FEFO-EQUAL-INV-001',current_date,'equal-expiry deterministic sale',true);
 v_sale:=(r->>'document_id')::uuid;
 select lot_id into v_allocated from public.duk_expiry_lot_allocations
  where business_id=b and sale_id=v_sale;
 if v_allocated<>v_first then
  raise exception 'Equal-expiry FEFO tie-break was not deterministic by UUID: expected %, got %',v_first,v_allocated;
 end if;
 r:=public.duk_post_inventory_document(b,'sale',loc,'CI-FEFO-EQUAL-SALE-001',
  jsonb_build_array(jsonb_build_object('product_id',p,'quantity',1,'unit_price',2)),
  null,null,null,'CI-FEFO-EQUAL-INV-001',current_date,'equal-expiry deterministic sale',true);
 if not coalesce((r->>'duplicate')::boolean,false) or (r->>'document_id')::uuid<>v_sale then
  raise exception 'Identical sale retry did not return original document: %',r;
 end if;
 if (select count(*) from public.duk_expiry_lot_allocations where business_id=b and sale_id=v_sale)<>1
    or (select count(*) from public.duk_sale_items where business_id=b and sale_id=v_sale)<>1 then
  raise exception 'Identical sale retry duplicated FEFO allocation or sale item';
 end if;
 begin
  perform public.duk_post_inventory_document(b,'sale',loc,'CI-FEFO-EQUAL-SALE-001',
   jsonb_build_array(jsonb_build_object('product_id',p,'quantity',2,'unit_price',2)),
   null,null,null,'CI-FEFO-EQUAL-INV-001',current_date,'changed payload must fail',true);
  raise exception 'Sale idempotency key accepted changed payload';
 exception when invalid_parameter_value then null;
 end;
end
$fefo_equal_expiry$;

rollback;
