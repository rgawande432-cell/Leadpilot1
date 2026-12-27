-- Batch 20 stock transfer audit integration. Disposable PostgreSQL only.
\set ON_ERROR_STOP on
select set_config('ci.b20_business','22222222-2222-4222-8222-222222222222',false);
select set_config('ci.b20_product',gen_random_uuid()::text,false);
select set_config('ci.b20_source',gen_random_uuid()::text,false);
select set_config('ci.b20_destination',gen_random_uuid()::text,false);
select set_config('ci.b20_supplier',gen_random_uuid()::text,false);
insert into public.duk_products(id,business_id,name,base_unit)
values(current_setting('ci.b20_product')::uuid,current_setting('ci.b20_business')::uuid,'CI Batch 20 transfer product','bag');
insert into public.duk_inventory_locations(id,business_id,name)
values(current_setting('ci.b20_source')::uuid,current_setting('ci.b20_business')::uuid,'CI Batch 20 source'),
      (current_setting('ci.b20_destination')::uuid,current_setting('ci.b20_business')::uuid,'CI Batch 20 destination');
insert into public.duk_suppliers(id,business_id,name)
values(current_setting('ci.b20_supplier')::uuid,current_setting('ci.b20_business')::uuid,'CI Batch 20 supplier');
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select public.duk_post_inventory_document(
 current_setting('ci.b20_business')::uuid,'purchase',current_setting('ci.b20_source')::uuid,
 'ci-b20-transfer-seed-0001',
 jsonb_build_array(jsonb_build_object('product_id',current_setting('ci.b20_product'),'quantity',9,'unit_cost',1)),
 current_setting('ci.b20_supplier')::uuid,null,null,null,current_date,'',true
);
select public.duk_post_stock_transfer(
 current_setting('ci.b20_business')::uuid,current_setting('ci.b20_source')::uuid,
 current_setting('ci.b20_destination')::uuid,'ci-b20-transfer-audit-0001',
 jsonb_build_array(jsonb_build_object('product_id',current_setting('ci.b20_product'),'quantity',3)),true
);
select count(*)=1 as one_transfer_event from public.duk_stock_transfer_events e
 join public.duk_stock_transfers t on t.business_id=e.business_id and t.id=e.transfer_id
 where e.business_id=current_setting('ci.b20_business')::uuid and t.idempotency_key='ci-b20-transfer-audit-0001'
 and e.source_location_id=current_setting('ci.b20_source')::uuid
 and e.destination_location_id=current_setting('ci.b20_destination')::uuid
 and e.actor_user_id='11111111-1111-4111-8111-111111111111'
 and e.event_type='stock_transfer_posted' \gset
\if :one_transfer_event
\else
\echo 'Batch 20 transfer audit event missing or incorrect'
\quit 1
\endif
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
select count(*)=0 as other_tenant_cannot_read from public.duk_stock_transfer_events
 where business_id=current_setting('ci.b20_business')::uuid \gset
\if :other_tenant_cannot_read
\else
\echo 'Foreign tenant can read stock transfer audit events'
\quit 1
\endif
do $$
begin
 begin
  insert into public.duk_stock_transfer_events(
   business_id,transfer_id,source_location_id,destination_location_id,
   source_transaction_id,destination_transaction_id,event_type
  ) select business_id,id,source_location_id,destination_location_id,
      source_transaction_id,destination_transaction_id,'stock_transfer_posted'
    from public.duk_stock_transfers where idempotency_key='ci-b20-transfer-audit-0001';
  raise exception 'authenticated user inserted forged transfer audit event';
 exception when insufficient_privilege then null;
 end;
end $$;
reset role;
do $$
declare v_event uuid;
begin
 select e.id into v_event from public.duk_stock_transfer_events e
 join public.duk_stock_transfers t on t.business_id=e.business_id and t.id=e.transfer_id
 where t.idempotency_key='ci-b20-transfer-audit-0001';
 begin
  update public.duk_stock_transfer_events set event_type='tampered' where id=v_event;
  raise exception 'transfer audit event was editable';
 exception when sqlstate '55000' then null;
 end;
 begin
  delete from public.duk_stock_transfer_events where id=v_event;
  raise exception 'transfer audit event was deletable';
 exception when sqlstate '55000' then null;
 end;
end $$;
