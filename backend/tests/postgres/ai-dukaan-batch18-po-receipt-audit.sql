-- Batch 18 immutable purchase-order receipt posting audit integration.
-- Runs only in disposable CI PostgreSQL after Batch 8 receiving + Batch 17 migrations.
\set ON_ERROR_STOP on
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select id as product_id from public.duk_products where business_id='22222222-2222-4222-8222-222222222222' and name='CI cement bag' \gset
select id as location_id from public.duk_inventory_locations where business_id='22222222-2222-4222-8222-222222222222' and name='CI shop' \gset
select id as supplier_id from public.duk_suppliers where business_id='22222222-2222-4222-8222-222222222222' and name='CI supplier' \gset
select public.duk_create_purchase_order(
 '22222222-2222-4222-8222-222222222222',:'supplier_id',:'location_id',
 'b18-po-receipt-audit-0001',
 jsonb_build_array(jsonb_build_object('product_id',:'product_id','quantity',2,'unit_cost',80)),
 current_date+4,'Batch 18 receipt audit fixture',true
) as created \gset
select (:'created'::jsonb->>'purchase_order_id') as po_id \gset
select public.duk_transition_purchase_order('22222222-2222-4222-8222-222222222222',:'po_id','approve',true);
select public.duk_transition_purchase_order('22222222-2222-4222-8222-222222222222',:'po_id','send',true);
do $null_po$
begin
 begin
  perform public.duk_receive_purchase_order(
   '22222222-2222-4222-8222-222222222222',
   (select id from public.duk_purchase_orders where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='b18-po-receipt-audit-0001'),
   'B18-NULL-LINES-0001','SUP-B18-NULL',null,current_date,'',true
  );
  raise exception 'NULL PO receipt lines unexpectedly succeeded';
 exception when sqlstate '22023' then null;
 end;
end $null_po$;
select public.duk_receive_purchase_order(
 '22222222-2222-4222-8222-222222222222',:'po_id','b18-receipt-audit-0001','SUP-B18-INV-001',
 jsonb_build_array(jsonb_build_object('purchase_order_item_id',(
  select id from public.duk_purchase_order_items where business_id='22222222-2222-4222-8222-222222222222' and purchase_order_id=:'po_id'
 ),'quantity_received',1,'lot_code','B18-AUDIT-LOT','expires_on',(current_date+90)::text)),current_date,'Batch 18 receipt audit',true
) as receipt_result \gset
select (:'receipt_result'::jsonb->>'receipt_id') as receipt_id \gset
select count(*)=1 as one_posted_event from public.duk_purchase_order_receipt_events
 where business_id='22222222-2222-4222-8222-222222222222' and receipt_id=:'receipt_id'
 and event_type='receipt_posted' and supplier_invoice_reference='SUP-B18-INV-001'
 and purchase_id=(:'receipt_result'::jsonb->>'purchase_id')::uuid \gset
\if :one_posted_event
\else
\echo 'receipt posting audit event missing or incomplete'
\quit 1
\endif
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
select count(*)=0 as other_tenant_cannot_read from public.duk_purchase_order_receipt_events
 where business_id='22222222-2222-4222-8222-222222222222' \gset
\if :other_tenant_cannot_read
\else
\echo 'foreign tenant can read receipt audit events'
\quit 1
\endif
do $$
begin
 begin
  insert into public.duk_purchase_order_receipt_events(
   business_id,receipt_id,purchase_order_id,purchase_id,event_type,supplier_invoice_reference
  ) values(
   '22222222-2222-4222-8222-222222222222',
   (select id from public.duk_purchase_order_receipts where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='b18-receipt-audit-0001'),
   (select id from public.duk_purchase_orders where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='b18-po-receipt-audit-0001'),
   (select purchase_id from public.duk_purchase_order_receipts where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='b18-receipt-audit-0001'),
   'receipt_posted','forged'
  );
  raise exception 'authenticated user inserted forged receipt event';
 exception when insufficient_privilege then null;
 end;
end $$;
reset role;
do $$
declare v_event uuid;
begin
 select id into v_event from public.duk_purchase_order_receipt_events
 where business_id='22222222-2222-4222-8222-222222222222'
 and receipt_id=(select id from public.duk_purchase_order_receipts where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='b18-receipt-audit-0001');
 begin
  update public.duk_purchase_order_receipt_events set supplier_invoice_reference='tampered' where id=v_event;
  raise exception 'receipt audit event was editable';
 exception when sqlstate '55000' then null;
 end;
 begin
  delete from public.duk_purchase_order_receipt_events where id=v_event;
  raise exception 'receipt audit event was deletable';
 exception when sqlstate '55000' then null;
 end;
end $$;
