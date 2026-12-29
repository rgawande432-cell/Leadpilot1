-- Batch 19 immutable sales-return audit integration.
-- Runs only on disposable CI PostgreSQL after Batch 4 and Batch 18 migrations.
\set ON_ERROR_STOP on
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select id as product_id from public.duk_products
 where business_id='22222222-2222-4222-8222-222222222222' and name='CI cement bag' \gset
select id as location_id from public.duk_inventory_locations
 where business_id='22222222-2222-4222-8222-222222222222' and name='CI shop' \gset
do $null_doc$
begin
 begin
  perform public.duk_post_inventory_document(
   '22222222-2222-4222-8222-222222222222','sale',(select id from public.duk_inventory_locations where business_id='22222222-2222-4222-8222-222222222222' and name='CI shop'),'B19-NULL-DOC-LINES',
   null,null,null,null,'B19-NULL-LINES',current_date,'NULL payload regression',true
  );
  raise exception 'NULL inventory document lines unexpectedly succeeded';
 exception when sqlstate '22023' then null;
 end;
 if exists(select 1 from public.duk_sales where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='B19-NULL-DOC-LINES') then
  raise exception 'NULL inventory document lines created a sale header';
 end if;
end $null_doc$;
select public.duk_post_inventory_document(
 '22222222-2222-4222-8222-222222222222','sale',:'location_id','B19-SALE-0001',
 jsonb_build_array(jsonb_build_object('product_id',:'product_id','quantity',1,'unit_price',100)),
 null,null,null,'B19-SALE-INV',current_date,'Batch 19 sale fixture',true
) as sale_result \gset
select (:'sale_result'::jsonb->>'document_id') as sale_id \gset
-- A return cannot be posted from a different shop location.
reset role;
set role service_role;
insert into public.duk_inventory_locations(business_id,name,location_type)
values('22222222-2222-4222-8222-222222222222','B19 other location','warehouse')
returning id as other_location_id \gset
reset role;
set role authenticated;
select set_config('ci.other_location_id', :'other_location_id', false);
select set_config('ci.product_id', :'product_id', false);
select set_config('ci.sale_id', :'sale_id', false);
select set_config('ci.location_id', :'location_id', false);
do $location_guard$
begin
 begin
  perform public.duk_post_inventory_document(
   '22222222-2222-4222-8222-222222222222','sale_return',current_setting('ci.other_location_id')::uuid,'B19-WRONG-LOCATION',
   jsonb_build_array(jsonb_build_object('product_id',current_setting('ci.product_id')::uuid,'quantity',1,'unit_price',100)),
   null,current_setting('ci.sale_id')::uuid,'Wrong location return',null,current_date,'location mismatch',true
  );
  raise exception 'sale return from another location unexpectedly succeeded';
 exception when sqlstate '22023' then null;
 end;
end $location_guard$;
select public.duk_post_inventory_document(
 '22222222-2222-4222-8222-222222222222','sale_return',:'location_id','B19-RETURN-0001',
 jsonb_build_array(jsonb_build_object('product_id',:'product_id','quantity',1,'unit_price',100)),
 null,:'sale_id','Customer returned damaged item',null,current_date,'Batch 19 return fixture',true
) as return_result \gset
select (:'return_result'::jsonb->>'document_id') as return_id \gset
do $over_return_guard$
begin
 begin
  perform public.duk_post_inventory_document(
   '22222222-2222-4222-8222-222222222222','sale_return',current_setting('ci.location_id')::uuid,'B19-OVER-RETURN',
   jsonb_build_array(jsonb_build_object('product_id',current_setting('ci.product_id')::uuid,'quantity',1,'unit_price',100)),
   null,current_setting('ci.sale_id')::uuid,'Cumulative return exceeds original sale',null,current_date,'over-return guard',true
  );
  raise exception 'cumulative sale return over original quantity unexpectedly succeeded';
 exception when check_violation then null;
 end;
end $over_return_guard$;
select count(*)=1 as one_audit_event from public.duk_sales_return_events
 where business_id='22222222-2222-4222-8222-222222222222' and return_id=:'return_id'
 and sale_id=:'sale_id' and event_type='sale_return_posted'
 and reason='Customer returned damaged item' and stock_transaction_id is not null \gset
\if :one_audit_event
\else
\echo 'sales return audit event missing or incomplete'
\quit 1
\endif
-- Replaying the same idempotency key must not add another event.
select public.duk_post_inventory_document(
 '22222222-2222-4222-8222-222222222222','sale_return',:'location_id','B19-RETURN-0001',
 jsonb_build_array(jsonb_build_object('product_id',:'product_id','quantity',1,'unit_price',100)),
 null,:'sale_id','Customer returned damaged item',null,current_date,'Batch 19 return fixture',true
) as replay \gset
select count(*)=1 as replay_kept_one_event from public.duk_sales_return_events
 where business_id='22222222-2222-4222-8222-222222222222' and return_id=:'return_id' \gset
\if :replay_kept_one_event
\else
\echo 'idempotent replay duplicated sales return audit event'
\quit 1
\endif
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
select count(*)=0 as other_tenant_cannot_read from public.duk_sales_return_events
 where business_id='22222222-2222-4222-8222-222222222222' \gset
\if :other_tenant_cannot_read
\else
\echo 'foreign tenant can read sales return audit events'
\quit 1
\endif
do $$
begin
 begin
  insert into public.duk_sales_return_events(business_id,return_id,sale_id,event_type,reason)
  values('22222222-2222-4222-8222-222222222222',
   (select id from public.duk_sales_returns where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='B19-RETURN-0001'),
   (select sale_id from public.duk_sales_returns where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='B19-RETURN-0001'),
   'sale_return_posted','forged');
  raise exception 'authenticated user inserted forged sales return event';
 exception when insufficient_privilege then null;
 end;
end $$;
reset role;
do $$
declare v_event uuid;
begin
 select id into v_event from public.duk_sales_return_events
 where business_id='22222222-2222-4222-8222-222222222222'
 and return_id=(select id from public.duk_sales_returns where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='B19-RETURN-0001');
 begin
  update public.duk_sales_return_events set reason='tampered' where id=v_event;
  raise exception 'sales return audit event was editable';
 exception when sqlstate '55000' then null;
 end;
 begin
  delete from public.duk_sales_return_events where id=v_event;
  raise exception 'sales return audit event was deletable';
 exception when sqlstate '55000' then null;
 end;
end $$;
