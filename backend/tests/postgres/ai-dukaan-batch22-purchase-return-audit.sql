-- Batch 22 immutable purchase-return audit integration.
-- Runs only on disposable CI PostgreSQL after Batch 21 migration.
\set ON_ERROR_STOP on
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select id as product_id from public.duk_products
 where business_id='22222222-2222-4222-8222-222222222222' and name='CI cement bag' \gset
select id as location_id from public.duk_inventory_locations
 where business_id='22222222-2222-4222-8222-222222222222' and name='CI shop' \gset
insert into public.duk_suppliers(business_id,name,is_active)
 values('22222222-2222-4222-8222-222222222222','CI Batch 22 audit supplier',true)
 returning id as supplier_id \gset
select id as supplier_id from public.duk_suppliers
 where business_id='22222222-2222-4222-8222-222222222222' and is_active order by created_at limit 1 \gset
select id as supplier_id from public.duk_suppliers
 where business_id='22222222-2222-4222-8222-222222222222' and name='CI supplier' \gset
select public.duk_post_inventory_document(
 '22222222-2222-4222-8222-222222222222','purchase',:'location_id','B22-PURCHASE-0001',
 jsonb_build_array(jsonb_build_object('product_id',:'product_id','quantity',2,'unit_cost',100)),
 :'supplier_id',null,null,'B22-PUR-INV',current_date,'Batch 22 purchase fixture',true
) as purchase_result \gset
select (:'purchase_result'::jsonb->>'document_id') as purchase_id \gset
select public.duk_post_inventory_document(
 '22222222-2222-4222-8222-222222222222','purchase_return',:'location_id','B22-RETURN-0001',
 jsonb_build_array(jsonb_build_object('product_id',:'product_id','quantity',1,'unit_cost',100)),
 null,:'purchase_id','Supplier sent damaged material',null,current_date,'Batch 22 return fixture',true
) as return_result \gset
select (:'return_result'::jsonb->>'document_id') as return_id \gset
select count(*)=1 as one_audit_event from public.duk_purchase_return_events
 where business_id='22222222-2222-4222-8222-222222222222' and return_id=:'return_id'
 and purchase_id=:'purchase_id' and event_type='purchase_return_posted'
 and reason='Supplier sent damaged material' and stock_transaction_id is not null
 and actor_user_id='11111111-1111-4111-8111-111111111111' \gset
\if :one_audit_event
\else
\echo 'purchase return audit event missing or incomplete'
\quit 1
\endif
-- Replaying the same idempotency key must not add another event.
select public.duk_post_inventory_document(
 '22222222-2222-4222-8222-222222222222','purchase_return',:'location_id','B22-RETURN-0001',
 jsonb_build_array(jsonb_build_object('product_id',:'product_id','quantity',1,'unit_cost',100)),
 null,:'purchase_id','Supplier sent damaged material',null,current_date,'Batch 22 return fixture',true
) as replay \gset
select count(*)=1 as replay_kept_one_event from public.duk_purchase_return_events
 where business_id='22222222-2222-4222-8222-222222222222' and return_id=:'return_id' \gset
\if :replay_kept_one_event
\else
\echo 'idempotent replay duplicated purchase return audit event'
\quit 1
\endif
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
select count(*)=0 as other_tenant_cannot_read from public.duk_purchase_return_events
 where business_id='22222222-2222-4222-8222-222222222222' \gset
\if :other_tenant_cannot_read
\else
\echo 'foreign tenant can read purchase return audit events'
\quit 1
\endif
do $$
begin
 begin
  insert into public.duk_purchase_return_events(business_id,return_id,purchase_id,event_type,reason)
  values('22222222-2222-4222-8222-222222222222',
   (select id from public.duk_purchase_returns where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='B22-RETURN-0001'),
   (select purchase_id from public.duk_purchase_returns where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='B22-RETURN-0001'),
   'purchase_return_posted','forged');
  raise exception 'authenticated user inserted forged purchase return event';
 exception when insufficient_privilege then null;
 end;
end $$;
reset role;
do $$
declare v_event uuid;
begin
 select id into v_event from public.duk_purchase_return_events
 where business_id='22222222-2222-4222-8222-222222222222'
 and return_id=(select id from public.duk_purchase_returns where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='B22-RETURN-0001');
 begin
  update public.duk_purchase_return_events set reason='tampered' where id=v_event;
  raise exception 'purchase return audit event was editable';
 exception when sqlstate '55000' then null;
 end;
 begin
  delete from public.duk_purchase_return_events where id=v_event;
  raise exception 'purchase return audit event was deletable';
 exception when sqlstate '55000' then null;
 end;
end $$;
