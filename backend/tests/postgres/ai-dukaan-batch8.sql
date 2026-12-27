-- Batch 8 reorder, purchase-order lifecycle, supplier tracking and tenant isolation.
-- Runs only in disposable CI PostgreSQL.
\set ON_ERROR_STOP on
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);

select id as product_id from public.duk_products
 where business_id='22222222-2222-4222-8222-222222222222' and name='CI cement bag' \gset
select id as location_id from public.duk_inventory_locations
 where business_id='22222222-2222-4222-8222-222222222222' and name='CI shop' \gset
select id as supplier_id from public.duk_suppliers
 where business_id='22222222-2222-4222-8222-222222222222' and name='CI supplier' \gset

-- SQL NULL line arrays must be rejected; no empty PO header may be persisted.
do $null_po_guard$
declare
 v_supplier uuid;
 v_location uuid;
begin
 select id into v_supplier from public.duk_suppliers
  where business_id='22222222-2222-4222-8222-222222222222' and name='CI supplier';
 select id into v_location from public.duk_inventory_locations
  where business_id='22222222-2222-4222-8222-222222222222' and name='CI shop';
 begin
  perform public.duk_create_purchase_order(
   '22222222-2222-4222-8222-222222222222',v_supplier,v_location,
   'ci-b8-po-null-lines',null::jsonb,current_date+7,'NULL line guard regression',true
  );
  raise exception 'SQL NULL purchase-order lines unexpectedly succeeded';
 exception when invalid_parameter_value then
  null;
 end;
 if exists(select 1 from public.duk_purchase_orders
  where business_id='22222222-2222-4222-8222-222222222222'
   and idempotency_key='ci-b8-po-null-lines') then
  raise exception 'SQL NULL purchase-order lines persisted an empty PO';
 end if;
end $null_po_guard$;

-- Recommendations must be tenant-scoped, grounded in stock and posted demand, and advisory only.
select count(*)>0 as recommendation_visible
from public.duk_reorder_recommendations
where business_id='22222222-2222-4222-8222-222222222222'
 and product_id=:'product_id' and location_id=:'location_id' \gset
\if :recommendation_visible
\else
\echo 'expected reorder recommendation missing'
\quit 1
\endif

select quantity::text as before_quantity from public.duk_stock_balances
where business_id='22222222-2222-4222-8222-222222222222'
 and product_id=:'product_id' and location_id=:'location_id' \gset

select public.duk_create_purchase_order(
 '22222222-2222-4222-8222-222222222222',:'supplier_id',:'location_id',
 'ci-b8-po-0001',
 jsonb_build_array(jsonb_build_object('product_id',:'product_id','quantity',12,'unit_cost',100)),
 current_date+7,'Batch 8 CI reorder purchase order',true
) as po_result \gset
select (:'po_result'::jsonb->>'purchase_order_id') as po_id \gset
select (:'po_result'::jsonb->>'success')::boolean as po_success \gset
\if :po_success
\else
\echo 'purchase order creation failed'
\quit 1
\endif

-- Retry with the same payload returns the original PO and creates no duplicate.
select public.duk_create_purchase_order(
 '22222222-2222-4222-8222-222222222222',:'supplier_id',:'location_id',
 'ci-b8-po-0001',
 jsonb_build_array(jsonb_build_object('product_id',:'product_id','quantity',12,'unit_cost',100)),
 current_date+7,'Batch 8 CI reorder purchase order',true
) as po_duplicate \gset
select (:'po_duplicate'::jsonb->>'duplicate')::boolean as is_duplicate \gset
\if :is_duplicate
\else
\echo 'purchase order idempotent retry was not recognized'
\quit 1
\endif
select count(*)=1 as single_po from public.duk_purchase_orders
where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='ci-b8-po-0001' \gset
\if :single_po
\else
\echo 'idempotency created duplicate purchase orders'
\quit 1
\endif
select count(*)=1 as single_po_item from public.duk_purchase_order_items
where business_id='22222222-2222-4222-8222-222222222222' and purchase_order_id=:'po_id' \gset
\if :single_po_item
\else
\echo 'purchase order item count mismatch'
\quit 1
\endif

-- Draft creation does not change inventory; approval and supplier dispatch require explicit confirmation.
select (select quantity::text from public.duk_stock_balances
 where business_id='22222222-2222-4222-8222-222222222222'
  and product_id=:'product_id' and location_id=:'location_id')=:'before_quantity' as stock_unchanged \gset
\if :stock_unchanged
\else
\echo 'purchase order draft unexpectedly changed stock'
\quit 1
\endif

select public.duk_transition_purchase_order(
 '22222222-2222-4222-8222-222222222222',:'po_id','approve',true
);
select public.duk_transition_purchase_order(
 '22222222-2222-4222-8222-222222222222',:'po_id','send',true
);
select count(*)=1 as supplier_tracking_visible
from public.duk_supplier_tracking
where business_id='22222222-2222-4222-8222-222222222222'
 and supplier_id=:'supplier_id' and open_order_count=1 and open_order_value=1200 \gset
\if :supplier_tracking_visible
\else
\echo 'supplier tracking view did not report the approved/sent PO'
\quit 1
\endif


-- Partial receipt posts through the existing purchase-document RPC and updates received quantities atomically.
select public.duk_receive_purchase_order(
 '22222222-2222-4222-8222-222222222222',:'po_id','ci-b8-rec-0001','SUP-INV-001',
 jsonb_build_array(jsonb_build_object('purchase_order_item_id',(
  select id from public.duk_purchase_order_items where business_id='22222222-2222-4222-8222-222222222222' and purchase_order_id=:'po_id'
 ),'quantity_received',5,'lot_code','B8-LOT-A','expires_on',(current_date+90)::text)),current_date,'First partial receipt',true
) as receipt_one \gset
select (:'receipt_one'::jsonb->>'status')='partially_received' as partial_state \gset
\if :partial_state
\else
\echo 'partial receipt did not set partially_received state'
\quit 1
\endif
select received_quantity=5 as received_qty_saved from public.duk_purchase_order_items
where business_id='22222222-2222-4222-8222-222222222222' and purchase_order_id=:'po_id' \gset
\if :received_qty_saved
\else
\echo 'partial receipt quantity was not persisted'
\quit 1
\endif
select count(*)=1 as invoice_saved from public.duk_purchase_order_receipts
where business_id='22222222-2222-4222-8222-222222222222' and purchase_order_id=:'po_id'
 and supplier_invoice_reference='SUP-INV-001' \gset
\if :invoice_saved
\else
\echo 'supplier invoice reference missing'
\quit 1
\endif
select (select quantity from public.duk_stock_balances where business_id='22222222-2222-4222-8222-222222222222' and product_id=:'product_id' and location_id=:'location_id')
 = (:'before_quantity'::numeric+5) as partial_stock_posted \gset
\if :partial_stock_posted
\else
\echo 'partial receipt did not update stock balance'
\quit 1
\endif
select count(*)=1 as receipt_ledger_linked
from public.duk_purchase_order_receipt_items ri
join public.duk_purchase_items pi on pi.id=ri.purchase_item_id and pi.business_id=ri.business_id
join public.duk_purchases p on p.id=pi.purchase_id and p.business_id=pi.business_id
where ri.business_id='22222222-2222-4222-8222-222222222222' and ri.receipt_id=(:'receipt_one'::jsonb->>'receipt_id')::uuid
 and p.stock_transaction_id is not null \gset
\if :receipt_ledger_linked
\else
\echo 'receipt is not linked to posted purchase stock transaction'
\quit 1
\endif

-- Same key + same payload is idempotent; it must not add another purchase or stock movement.
select public.duk_receive_purchase_order(
 '22222222-2222-4222-8222-222222222222',:'po_id','ci-b8-rec-0001','SUP-INV-001',
 jsonb_build_array(jsonb_build_object('purchase_order_item_id',(
  select id from public.duk_purchase_order_items where business_id='22222222-2222-4222-8222-222222222222' and purchase_order_id=:'po_id'
 ),'quantity_received',5,'lot_code','B8-LOT-A','expires_on',(current_date+90)::text)),current_date,'First partial receipt',true
) as receipt_retry \gset
select (:'receipt_retry'::jsonb->>'duplicate')::boolean as receipt_duplicate \gset
\if :receipt_duplicate
\else
\echo 'receipt retry was not idempotent'
\quit 1
\endif
select count(*)=1 as single_receipt from public.duk_purchase_order_receipts
where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='ci-b8-rec-0001' \gset
\if :single_receipt
\else
\echo 'duplicate receipt header created'
\quit 1
\endif

-- An over-receipt must fail while leaving both PO received quantity and stock unchanged.
do $$
declare v_item uuid;
begin
 select id into v_item from public.duk_purchase_order_items
 where business_id='22222222-2222-4222-8222-222222222222'
  and purchase_order_id=(select id from public.duk_purchase_orders where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='ci-b8-po-0001');
 begin
  perform public.duk_receive_purchase_order(
   '22222222-2222-4222-8222-222222222222',
   (select id from public.duk_purchase_orders where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='ci-b8-po-0001'),
   'ci-b8-rec-over','SUP-INV-OVER',
   jsonb_build_array(jsonb_build_object('purchase_order_item_id',v_item,'quantity_received',8)),
   current_date,'Over receipt must fail',true
  );
  raise exception 'over-receipt unexpectedly succeeded';
 exception when check_violation then
  null;
 end;
end $$;
select received_quantity=5 as overreceipt_did_not_change_po from public.duk_purchase_order_items
where business_id='22222222-2222-4222-8222-222222222222' and purchase_order_id=:'po_id' \gset
\if :overreceipt_did_not_change_po
\else
\echo 'over-receipt changed PO quantity'
\quit 1
\endif

-- Final receipt moves the PO to received and outstanding supplier commitment to zero.
select public.duk_receive_purchase_order(
 '22222222-2222-4222-8222-222222222222',:'po_id','ci-b8-rec-0002','SUP-INV-002',
 jsonb_build_array(jsonb_build_object('purchase_order_item_id',(
  select id from public.duk_purchase_order_items where business_id='22222222-2222-4222-8222-222222222222' and purchase_order_id=:'po_id'
 ),'quantity_received',7,'lot_code','B8-LOT-B','expires_on',(current_date+120)::text)),current_date,'Final receipt',true
) as receipt_two \gset
select (:'receipt_two'::jsonb->>'status')='received' as final_state \gset
\if :final_state
\else
\echo 'final receipt did not set received state'
\quit 1
\endif
select received_quantity=ordered_quantity as all_received from public.duk_purchase_order_items
where business_id='22222222-2222-4222-8222-222222222222' and purchase_order_id=:'po_id' \gset
\if :all_received
\else
\echo 'PO line is not fully received'
\quit 1
\endif
select quantity::numeric=:'before_quantity'::numeric+12 as stock_reconciled from public.duk_stock_balances
where business_id='22222222-2222-4222-8222-222222222222' and product_id=:'product_id' and location_id=:'location_id' \gset
\if :stock_reconciled
\else
\echo 'stock balance does not reconcile with received PO quantities'
\quit 1
\endif
select partially_received_order_count=0 and received_order_count=1 and open_order_value=0
 as supplier_tracking_reconciled
from public.duk_supplier_tracking
where business_id='22222222-2222-4222-8222-222222222222' and supplier_id=:'supplier_id' \gset
\if :supplier_tracking_reconciled
\else
\echo 'supplier tracking receipt totals are incorrect'
\quit 1
\endif

-- A different tenant cannot see another shop's reorder advice, PO or supplier tracking.
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
select count(*)=0 as cross_tenant_po_hidden from public.duk_purchase_orders
where business_id='22222222-2222-4222-8222-222222222222' \gset
\if :cross_tenant_po_hidden
\else
\echo 'cross-tenant purchase order leaked'
\quit 1
\endif
select count(*)=0 as cross_tenant_reorder_hidden from public.duk_reorder_recommendations
where business_id='22222222-2222-4222-8222-222222222222' \gset
\if :cross_tenant_reorder_hidden
\else
\echo 'cross-tenant reorder recommendations leaked'
\quit 1
\endif
select count(*)=0 as cross_tenant_receipts_hidden from public.duk_purchase_order_receipts where business_id='22222222-2222-4222-8222-222222222222' \gset
\if :cross_tenant_receipts_hidden
\else
\echo 'cross-tenant receipt leaked'
\quit 1
\endif
select count(*)=0 as cross_tenant_receipt_items_hidden from public.duk_purchase_order_receipt_items where business_id='22222222-2222-4222-8222-222222222222' \gset
\if :cross_tenant_receipt_items_hidden
\else
\echo 'cross-tenant receipt items leaked'
\quit 1
\endif
select count(*)=0 as cross_tenant_supplier_hidden from public.duk_supplier_tracking
where business_id='22222222-2222-4222-8222-222222222222' \gset
\if :cross_tenant_supplier_hidden
\else
\echo 'cross-tenant supplier tracking leaked'
\quit 1
\endif
do $$
begin
 begin
  perform public.duk_receive_purchase_order(
   '22222222-2222-4222-8222-222222222222',
   (select id from public.duk_purchase_orders where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='ci-b8-po-0001'),
   'ci-b8-cross-tenant','SUP-INV-CROSS',
   jsonb_build_array(jsonb_build_object('purchase_order_item_id',(
    select id from public.duk_purchase_order_items where business_id='22222222-2222-4222-8222-222222222222'
     and purchase_order_id=(select id from public.duk_purchase_orders where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='ci-b8-po-0001')
   ),'quantity_received',1)),current_date,'cross tenant attempt',true
  );
  raise exception 'cross-tenant receipt unexpectedly succeeded';
 exception when insufficient_privilege then
  null;
 end;
end $$;
reset role;
