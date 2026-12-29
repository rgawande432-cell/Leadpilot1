-- Batch 15 FEFO allocation audit integration. Disposable PostgreSQL only.
begin;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$
declare
 shop uuid := '22222222-2222-4222-8222-222222222222';
 product_id uuid;
 location_id uuid;
 v_sale_id uuid := gen_random_uuid();
 sale_item_id uuid;
 lot_a jsonb;
 lot_b jsonb;
 allocated numeric(14,3);
 expired_product uuid;
 expired_sale uuid := gen_random_uuid();
begin
 insert into public.duk_products(business_id,name,sku,base_unit)
 values(shop,'Batch 15 FEFO audit product','B15-FEFO-SKU','piece') returning id into product_id;
 insert into public.duk_inventory_locations(business_id,name,location_type)
 values(shop,'Batch 15 FEFO audit location','shop') returning id into location_id;
 lot_a:=public.duk_register_expiry_lot(shop,product_id,location_id,'B15-EARLY',3,current_date+10,'');
 lot_b:=public.duk_register_expiry_lot(shop,product_id,location_id,'B15-LATE',5,current_date+20,'');
 insert into public.duk_sales(business_id,id,location_id,idempotency_key,request_hash,document_date)
 values(shop,v_sale_id,location_id,'B15-SALE-0001',md5('b15-sale'),current_date);
 insert into public.duk_sale_items(business_id,sale_id,product_id,line_no,quantity,unit_price)
 values(shop,v_sale_id,product_id,1,4,10) returning id into sale_item_id;

 select coalesce(sum(a.quantity),0) into allocated
 from public.duk_expiry_lot_allocations a where a.business_id=shop and a.sale_id=v_sale_id;
 if allocated<>4 then raise exception 'Expected 4 allocated units, got %',allocated; end if;
 if (select count(*) from public.duk_expiry_lot_allocations a
     where a.business_id=shop and a.sale_id=v_sale_id and a.lot_code='B15-EARLY' and a.quantity=3)<>1
 then raise exception 'FEFO did not consume the earliest-expiring lot first'; end if;
 if (select count(*) from public.duk_expiry_lot_allocations a
     where a.business_id=shop and a.sale_id=v_sale_id and a.lot_code='B15-LATE' and a.quantity=1)<>1
 then raise exception 'FEFO did not allocate the remainder to the next lot'; end if;

 -- Expired stock remains in the ledger but must never satisfy a new sale.
 insert into public.duk_products(business_id,name,sku,base_unit)
 values(shop,'Batch 15 expired-only product','B15-EXPIRED-SKU','piece') returning id into expired_product;
 perform public.duk_register_expiry_lot(shop,expired_product,location_id,'B15-EXPIRED-ONLY',2,current_date-1,'expired lot guard');
 insert into public.duk_sales(business_id,id,location_id,idempotency_key,request_hash,document_date)
 values(shop,expired_sale,location_id,'B15-EXPIRED-SALE',md5('b15-expired-sale'),current_date);
 begin
  insert into public.duk_sale_items(business_id,sale_id,product_id,line_no,quantity,unit_price)
  values(shop,expired_sale,expired_product,1,1,10);
  raise exception 'FEFO sale unexpectedly consumed expired stock';
 exception when check_violation then null;
 end;
 if (select remaining_quantity from public.duk_expiry_lots x where x.business_id=shop and x.product_id=expired_product and x.lot_code='B15-EXPIRED-ONLY')<>2
 then raise exception 'Expired lot quantity changed after rejected sale'; end if;
 if exists(select 1 from public.duk_expiry_lot_allocations where business_id=shop and sale_id=expired_sale)
 then raise exception 'Rejected expired-stock sale created allocation audit'; end if;
 begin
  update public.duk_expiry_lot_allocations set quantity=99
  where business_id=shop and sale_id=v_sale_id;
  raise exception 'Audit allocation update unexpectedly succeeded';
 exception when sqlstate '55000' then null;
 end;
 begin
  delete from public.duk_expiry_lot_allocations where business_id=shop and sale_id=v_sale_id;
  raise exception 'Audit allocation delete unexpectedly succeeded';
 exception when sqlstate '55000' then null;
 end;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
do $$
declare visible_count integer;
begin
 select count(*) into visible_count from public.duk_expiry_lot_allocations
 where business_id='22222222-2222-4222-8222-222222222222';
 if visible_count<>0 then raise exception 'Foreign owner can read another shop allocation audit'; end if;
 begin
  insert into public.duk_expiry_lot_allocations(
   business_id,sale_id,sale_item_id,lot_id,product_id,location_id,lot_code,expires_on,quantity
  )
  select business_id,sale_id,sale_item_id,lot_id,product_id,location_id,'FORGED',expires_on,1
  from public.duk_expiry_lot_allocations limit 1;
  raise exception 'Direct allocation insert unexpectedly succeeded';
 exception when insufficient_privilege then null;
 end;
end $$;
rollback;
