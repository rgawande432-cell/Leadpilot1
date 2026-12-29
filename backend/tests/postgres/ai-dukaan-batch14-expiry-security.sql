-- Batch 14 expiry-lot security integration. Disposable CI PostgreSQL only.
begin;
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$
declare
  shop uuid := '22222222-2222-4222-8222-222222222222';
  product_id uuid;
  location_id uuid;
  first_result jsonb;
  duplicate_result jsonb;
  visible_count integer;
begin
  insert into public.duk_products(business_id,name,sku,base_unit)
  values(shop,'Batch 14 expiry product','B14-LOT-SKU','piece') returning id into product_id;
  insert into public.duk_inventory_locations(business_id,name,location_type)
  values(shop,'Batch 14 expiry location','shop') returning id into location_id;

  first_result := public.duk_register_expiry_lot(
    shop,product_id,location_id,'LOT-B14-001',12,'2027-12-31','CI lot registration'
  );
  if not coalesce((first_result->>'success')::boolean,false)
     or coalesce((first_result->>'duplicate')::boolean,true) then
    raise exception 'First expiry lot registration did not create a new lot: %',first_result;
  end if;

  duplicate_result := public.duk_register_expiry_lot(
    shop,product_id,location_id,'LOT-B14-001',12,'2027-12-31','CI lot registration'
  );
  if not coalesce((duplicate_result->>'duplicate')::boolean,false)
     or duplicate_result->>'lot_id' is distinct from first_result->>'lot_id' then
    raise exception 'Exact retry did not return the original lot: %',duplicate_result;
  end if;

  begin
    perform public.duk_register_expiry_lot(
      shop,product_id,location_id,'LOT-B14-001',99,'2027-12-31','changed retry'
    );
    raise exception 'Conflicting duplicate lot registration unexpectedly succeeded';
  exception when sqlstate '22023' then null;
  end;

  begin
    perform public.duk_register_expiry_lot(
      shop,product_id,location_id,'LOT-B14-001',12,'2028-12-31','CI lot registration'
    );
    raise exception 'Expiry date changed retry unexpectedly succeeded';
  exception when sqlstate '22023' then null;
  end;

  begin
    perform public.duk_register_expiry_lot(
      shop,product_id,location_id,'LOT-B14-001',12,'2027-12-31','changed notes only'
    );
    raise exception 'Notes changed retry unexpectedly succeeded';
  exception when sqlstate '22023' then null;
  end;

  begin
    update public.duk_expiry_lots set remaining_quantity=999
    where id=(first_result->>'lot_id')::uuid;
    raise exception 'Direct expiry-lot balance update unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into public.duk_expiry_lots(
      business_id,product_id,location_id,lot_code,received_quantity,remaining_quantity,expires_on
    ) values(shop,product_id,location_id,'DIRECT-INSERT',1,1,'2027-12-31');
    raise exception 'Direct expiry-lot insert unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
  select count(*) into visible_count from public.duk_expiry_lots
    where id=(first_result->>'lot_id')::uuid;
  if visible_count <> 0 then raise exception 'Foreign owner can read another shop expiry lot'; end if;

  begin
    perform public.duk_register_expiry_lot(
      shop,product_id,location_id,'FOREIGN-OWNER',1,'2027-12-31',''
    );
    raise exception 'Foreign owner registered a lot for another shop';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;
