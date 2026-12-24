-- Batch 22 low-stock acknowledgement integration. Disposable PostgreSQL only.
\set ON_ERROR_STOP on
select set_config('ci.b22_business','22222222-2222-4222-8222-222222222222',false);
select set_config('ci.b22_product',gen_random_uuid()::text,false);
select set_config('ci.b22_location',gen_random_uuid()::text,false);
insert into public.duk_products(id,business_id,name,base_unit,reorder_level)
values(current_setting('ci.b22_product')::uuid,current_setting('ci.b22_business')::uuid,'CI Batch 22 rice','kg',5);
insert into public.duk_inventory_locations(id,business_id,name)
values(current_setting('ci.b22_location')::uuid,current_setting('ci.b22_business')::uuid,'CI Batch 22 shop');
insert into public.duk_stock_balances(business_id,product_id,location_id,quantity)
values(current_setting('ci.b22_business')::uuid,current_setting('ci.b22_product')::uuid,current_setting('ci.b22_location')::uuid,3);
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select public.duk_acknowledge_low_stock_alert(current_setting('ci.b22_business')::uuid,current_setting('ci.b22_product')::uuid,current_setting('ci.b22_location')::uuid,'Reorder tomorrow');
select count(*)=1 as acknowledgement_created from public.duk_low_stock_acknowledgements
 where business_id=current_setting('ci.b22_business')::uuid and product_id=current_setting('ci.b22_product')::uuid
 and available_quantity=3 and alert_threshold=5 \gset
\if :acknowledgement_created
\else
\echo 'Batch 22 acknowledgement missing'
\quit 1
\endif
select (public.duk_acknowledge_low_stock_alert(current_setting('ci.b22_business')::uuid,current_setting('ci.b22_product')::uuid,current_setting('ci.b22_location')::uuid,'Reorder tomorrow')->>'duplicate')::boolean as duplicate_ack \gset
\if :duplicate_ack
\else
\echo 'Repeated acknowledgement was not idempotent'
\quit 1
\endif
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
select count(*)=0 as tenant_isolated from public.duk_low_stock_acknowledgements
 where business_id=current_setting('ci.b22_business')::uuid \gset
\if :tenant_isolated
\else
\echo 'Foreign tenant can read acknowledgement'
\quit 1
\endif
do $$
begin
 begin
  perform public.duk_acknowledge_low_stock_alert(current_setting('ci.b22_business')::uuid,current_setting('ci.b22_product')::uuid,current_setting('ci.b22_location')::uuid,'forbidden');
  raise exception 'foreign tenant acknowledged another business alert';
 exception when insufficient_privilege then null;
 end;
end $$;
reset role;
do $$
declare v_id uuid;
begin
 select id into v_id from public.duk_low_stock_acknowledgements
 where business_id=current_setting('ci.b22_business')::uuid and product_id=current_setting('ci.b22_product')::uuid;
 begin
  update public.duk_low_stock_acknowledgements set note='tampered' where id=v_id;
  raise exception 'acknowledgement history was editable';
 exception when sqlstate '55000' then null;
 end;
 begin
  delete from public.duk_low_stock_acknowledgements where id=v_id;
  raise exception 'acknowledgement history was deletable';
 exception when sqlstate '55000' then null;
 end;
end $$;
update public.duk_stock_balances set quantity=2
 where business_id=current_setting('ci.b22_business')::uuid and product_id=current_setting('ci.b22_product')::uuid
 and location_id=current_setting('ci.b22_location')::uuid;
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select public.duk_acknowledge_low_stock_alert(current_setting('ci.b22_business')::uuid,current_setting('ci.b22_product')::uuid,current_setting('ci.b22_location')::uuid,'New lower-stock incident');
select count(*)=2 as changed_snapshot_can_be_acknowledged from public.duk_low_stock_acknowledgements
 where business_id=current_setting('ci.b22_business')::uuid and product_id=current_setting('ci.b22_product')::uuid \gset
\if :changed_snapshot_can_be_acknowledged
\else
\echo 'Changed low-stock snapshot did not allow a new acknowledgement'
\quit 1
\endif
reset role;
