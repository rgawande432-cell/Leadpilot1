-- Batch 23 immutable customer-sale audit integration.
-- Runs only on disposable CI PostgreSQL after Batch 22 migrations.
\\set ON_ERROR_STOP on
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select id as product_id from public.duk_products
 where business_id='22222222-2222-4222-8222-222222222222' and name='CI cement bag' \\gset
select id as location_id from public.duk_inventory_locations
 where business_id='22222222-2222-4222-8222-222222222222' and name='CI shop' \\gset
select public.duk_post_inventory_document(
 '22222222-2222-4222-8222-222222222222','sale',:'location_id','B23-SALE-0001',
 jsonb_build_array(jsonb_build_object('product_id',:'product_id','quantity',1,'unit_price',100)),
 null,null,null,'B23-SALE-INV',current_date,'Batch 23 sale fixture',true
) as sale_result \\gset
select (:'sale_result'::jsonb->>'document_id') as sale_id \\gset
select count(*)=1 as one_audit_event from public.duk_sale_events
 where business_id='22222222-2222-4222-8222-222222222222' and sale_id=:'sale_id'
 and event_type='sale_posted' and stock_transaction_id is not null
 and actor_user_id='11111111-1111-4111-8111-111111111111' \\gset
\\if :one_audit_event
\\else
\\echo 'customer sale audit event missing or incomplete'
\\quit 1
\\endif
-- Replaying the same idempotency key must not add another event.
select public.duk_post_inventory_document(
 '22222222-2222-4222-8222-222222222222','sale',:'location_id','B23-SALE-0001',
 jsonb_build_array(jsonb_build_object('product_id',:'product_id','quantity',1,'unit_price',100)),
 null,null,null,'B23-SALE-INV',current_date,'Batch 23 sale fixture',true
) as replay \\gset
select count(*)=1 as replay_kept_one_event from public.duk_sale_events
 where business_id='22222222-2222-4222-8222-222222222222' and sale_id=:'sale_id' \\gset
\\if :replay_kept_one_event
\\else
\\echo 'idempotent replay duplicated sale audit event'
\\quit 1
\\endif
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
select count(*)=0 as other_tenant_cannot_read from public.duk_sale_events
 where business_id='22222222-2222-4222-8222-222222222222' \\gset
\\if :other_tenant_cannot_read
\\else
\\echo 'foreign tenant can read sale audit events'
\\quit 1
\\endif
do $$
begin
 begin
  insert into public.duk_sale_events(business_id,sale_id,event_type)
  values('22222222-2222-4222-8222-222222222222',
   (select id from public.duk_sales where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='B23-SALE-0001'),
   'sale_posted');
  raise exception 'authenticated user inserted forged sale audit event';
 exception when insufficient_privilege then null;
 end;
end $$;
reset role;
do $$
declare v_event uuid;
begin
 select id into v_event from public.duk_sale_events
 where business_id='22222222-2222-4222-8222-222222222222'
 and sale_id=(select id from public.duk_sales where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='B23-SALE-0001');
 begin
  update public.duk_sale_events set event_type='sale_posted' where id=v_event;
  raise exception 'sale audit event was editable';
 exception when sqlstate '55000' then null;
 end;
 begin
  delete from public.duk_sale_events where id=v_event;
  raise exception 'sale audit event was deletable';
 exception when sqlstate '55000' then null;
 end;
end $$;
