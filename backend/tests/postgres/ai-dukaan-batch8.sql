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
  and product_id=:'product_id' and location_id=:'location_id')=: 'before_quantity' as stock_unchanged \gset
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
select count(*)=0 as cross_tenant_supplier_hidden from public.duk_supplier_tracking
where business_id='22222222-2222-4222-8222-222222222222' \gset
\if :cross_tenant_supplier_hidden
\else
\echo 'cross-tenant supplier tracking leaked'
\quit 1
\endif
reset role;
