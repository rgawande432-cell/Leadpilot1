-- Batch 17 immutable purchase-order lifecycle audit integration.
-- Runs only on disposable CI PostgreSQL after Batch 8 fixtures.
\set ON_ERROR_STOP on
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select id as product_id from public.duk_products
 where business_id='22222222-2222-4222-8222-222222222222' and name='CI cement bag' \gset
select id as location_id from public.duk_inventory_locations
 where business_id='22222222-2222-4222-8222-222222222222' and name='CI shop' \gset
select id as supplier_id from public.duk_suppliers
 where business_id='22222222-2222-4222-8222-222222222222' and name='CI supplier' \gset

select public.duk_create_purchase_order(
 '22222222-2222-4222-8222-222222222222',:'supplier_id',:'location_id',
 'b17-po-audit-0001',
 jsonb_build_array(jsonb_build_object('product_id',:'product_id','quantity',3,'unit_cost',75)),
 current_date+5,'Batch 17 status audit fixture',true
) as created \gset
select (:'created'::jsonb->>'purchase_order_id') as po_id \gset
select public.duk_transition_purchase_order('22222222-2222-4222-8222-222222222222',:'po_id','approve',true);
select public.duk_transition_purchase_order('22222222-2222-4222-8222-222222222222',:'po_id','send',true);

do $sequential_retry$
declare v_event_count integer; v_po_id uuid;
begin
 select id into v_po_id from public.duk_purchase_orders
  where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='b17-po-audit-0001';
 begin
  perform public.duk_transition_purchase_order('22222222-2222-4222-8222-222222222222',v_po_id,'approve',true);
  raise exception 'repeat approve retry was accepted';
 exception when sqlstate '22023' then null;
 end;
 begin
  perform public.duk_transition_purchase_order('22222222-2222-4222-8222-222222222222',v_po_id,'send',true);
  raise exception 'repeat send retry was accepted';
 exception when sqlstate '22023' then null;
 end;
 select count(*) into v_event_count from public.duk_purchase_order_status_events
  where business_id='22222222-2222-4222-8222-222222222222' and purchase_order_id=v_po_id;
 if v_event_count <> 3 then
  raise exception 'event count changed after sequential retry: %',v_event_count;
 end if;
end $sequential_retry$;

select count(*)=3 as all_events_recorded
 from public.duk_purchase_order_status_events
 where business_id='22222222-2222-4222-8222-222222222222' and purchase_order_id=:'po_id' \gset
\if :all_events_recorded
\else
\echo 'expected draft, approved and sent audit events'
\quit 1
\endif
select count(*)=1 as correct_transition_chain
 from public.duk_purchase_order_status_events
 where business_id='22222222-2222-4222-8222-222222222222' and purchase_order_id=:'po_id'
 and from_status='draft' and to_status='approved' \gset
\if :correct_transition_chain
\else
\echo 'missing draft to approved transition'
\quit 1
\endif
select count(*)=1 as sent_transition
 from public.duk_purchase_order_status_events
 where business_id='22222222-2222-4222-8222-222222222222' and purchase_order_id=:'po_id'
 and from_status='approved' and to_status='sent' \gset
\if :sent_transition
\else
\echo 'missing approved to sent transition'
\quit 1
\endif
select count(*)=3 as owner_can_read
 from public.duk_purchase_order_status_events
 where business_id='22222222-2222-4222-8222-222222222222' and purchase_order_id=:'po_id' \gset
\if :owner_can_read
\else
\echo 'owner cannot read PO history'
\quit 1
\endif

select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
select count(*)=0 as other_tenant_cannot_read
 from public.duk_purchase_order_status_events
 where business_id='22222222-2222-4222-8222-222222222222' \gset
\if :other_tenant_cannot_read
\else
\echo 'foreign tenant can read purchase order history'
\quit 1
\endif
do $$
begin
 begin
  insert into public.duk_purchase_order_status_events(business_id,purchase_order_id,to_status)
  values('22222222-2222-4222-8222-222222222222',
   (select id from public.duk_purchase_orders where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='b17-po-audit-0001'),
   'cancelled');
  raise exception 'authenticated user inserted a forged status event';
 exception when insufficient_privilege then null;
 end;
end $$;
reset role;

do $$
declare v_event uuid;
begin
 select id into v_event from public.duk_purchase_order_status_events
 where business_id='22222222-2222-4222-8222-222222222222'
 and purchase_order_id=(select id from public.duk_purchase_orders where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='b17-po-audit-0001')
 order by occurred_at limit 1;
 begin
  update public.duk_purchase_order_status_events set to_status='cancelled' where id=v_event;
  raise exception 'immutable purchase order status history was editable';
 exception when sqlstate '55000' then null;
 end;
 begin
  delete from public.duk_purchase_order_status_events where id=v_event;
  raise exception 'immutable purchase order status history was deletable';
 exception when sqlstate '55000' then null;
 end;
end $$;
