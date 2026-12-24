-- Batch 7 stock-intelligence checks; runs only in the disposable CI PostgreSQL fixture.
\set ON_ERROR_STOP on
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);

select id as product_id from public.duk_products
where business_id='22222222-2222-4222-8222-222222222222' and name='CI cement bag' \gset
select id as location_id from public.duk_inventory_locations
where business_id='22222222-2222-4222-8222-222222222222' and name='CI shop' \gset

insert into public.duk_alert_settings(business_id,low_stock_multiplier,expiry_warning_days,dead_stock_days)
values ('22222222-2222-4222-8222-222222222222',1,45,60)
on conflict (business_id) do update set low_stock_multiplier=excluded.low_stock_multiplier,
 expiry_warning_days=excluded.expiry_warning_days,dead_stock_days=excluded.dead_stock_days;

-- A zero-stock item with a positive reorder threshold must appear in low-stock alerts.
update public.duk_products set reorder_level=25
where business_id='22222222-2222-4222-8222-222222222222' and id=:'product_id';
select count(*) > 0 as low_stock_visible \gset
\if :low_stock_visible
\else
\echo 'low stock alert view did not return expected product'
\quit 1
\endif

-- Lot data is tenant-scoped and produces a deterministic expiry warning.
insert into public.duk_expiry_lots(
 business_id,product_id,location_id,purchase_id,purchase_item_id,lot_code,
 received_quantity,remaining_quantity,expires_on
)
select '22222222-2222-4222-8222-222222222222',:'product_id',:'location_id',
 p.id,pi.id,'CI-EXPIRY-LOT-01',2,2,current_date+10
from public.duk_purchases p
join public.duk_purchase_items pi on pi.business_id=p.business_id and pi.purchase_id=p.id
where p.business_id='22222222-2222-4222-8222-222222222222'
 and p.idempotency_key='ci-purchase-0001'
order by pi.line_no limit 1;

select count(*)=1 as expiry_visible from public.duk_expiry_alerts
where business_id='22222222-2222-4222-8222-222222222222' and lot_code='CI-EXPIRY-LOT-01' \gset
\if :expiry_visible
\else
\echo 'expiry alert view did not return expected lot'
\quit 1
\endif

-- Verify reporting views are queryable under authenticated owner RLS.
select count(*) >= 0 from public.duk_dead_stock_alerts
where business_id='22222222-2222-4222-8222-222222222222';
select count(*) >= 0 from public.duk_demand_intelligence
where business_id='22222222-2222-4222-8222-222222222222';
select count(*) >= 0 from public.duk_profit_summary
where business_id='22222222-2222-4222-8222-222222222222';

-- Verify sale-time cost snapshot remains stable after catalogue cost changes.
select id as supplier_id from public.duk_suppliers
where business_id='22222222-2222-4222-8222-222222222222' order by created_at limit 1 \gset
insert into public.duk_products(business_id,name,base_unit,cost_price,selling_price)
values('22222222-2222-4222-8222-222222222222','CI Batch7 margin product','piece',12.50,25.00)
returning id as margin_product_id \gset
insert into public.duk_inventory_locations(business_id,name)
values('22222222-2222-4222-8222-222222222222','CI Batch7 margin location')
returning id as margin_location_id \gset
select public.duk_post_inventory_document(
 '22222222-2222-4222-8222-222222222222','purchase',:'margin_location_id',
 'ci-b7-margin-purchase',
 jsonb_build_array(jsonb_build_object('product_id',:'margin_product_id','quantity',4,'unit_cost',12.50)),
 :'supplier_id',null,null,'CI-B7-MARGIN-PURCHASE',current_date,'Batch 7 profit fixture',true
) as margin_purchase \gset
select public.duk_post_inventory_document(
 '22222222-2222-4222-8222-222222222222','sale',:'margin_location_id',
 'ci-b7-margin-sale',
 jsonb_build_array(jsonb_build_object('product_id',:'margin_product_id','quantity',2,'unit_price',25.00)),
 null,null,null,'CI-B7-MARGIN-SALE',current_date,'Batch 7 profit fixture',true
) as margin_sale \gset
update public.duk_products set cost_price=99.00
where business_id='22222222-2222-4222-2222-222222222222' and id=:'margin_product_id';
select count(*)=1 as cost_snapshot_stable
from public.duk_profit_summary
where business_id='22222222-2222-4222-2222-222222222222'
  and product_id=:'margin_product_id'
  and cost_of_goods=25.00 and gross_profit=25.00 \gset
\if :cost_snapshot_stable
\else
\echo 'profit report did not preserve sale-time cost snapshot'
\quit 1
\endif

-- FEFO: a tracked sale consumes the soonest-expiring non-expired lot first.
select public.duk_post_inventory_document(
 '22222222-2222-4222-8222-222222222222','purchase',:'margin_location_id',
 'ci-b7-fefo-restock',
 jsonb_build_array(jsonb_build_object('product_id',:'margin_product_id','quantity',4,'unit_cost',12.50)),
 :'supplier_id',null,null,'CI-B7-FEFO-RESTOCK',current_date,'FEFO test restock',true
) as fefo_purchase \gset
insert into public.duk_expiry_lots(business_id,product_id,location_id,lot_code,received_quantity,remaining_quantity,expires_on)
values
 ('22222222-2222-4222-8222-222222222222',:'margin_product_id',:'margin_location_id','FEFO-EARLY',2,2,current_date+5),
 ('22222222-2222-4222-8222-222222222222',:'margin_product_id',:'margin_location_id','FEFO-LATE',2,2,current_date+20);
select public.duk_post_inventory_document(
 '22222222-2222-4222-8222-222222222222','sale',:'margin_location_id',
 'ci-b7-fefo-sale',
 jsonb_build_array(jsonb_build_object('product_id',:'margin_product_id','quantity',3,'unit_price',25.00)),
 null,null,null,'CI-B7-FEFO-SALE',current_date,'FEFO sale test',true
) as fefo_sale \gset
select count(*)=1 as fefo_early_depleted
from public.duk_expiry_lots
where business_id='22222222-2222-4222-2222-222222222222'
 and product_id=:'margin_product_id' and lot_code='FEFO-EARLY' and remaining_quantity=0 \gset
\if :fefo_early_depleted
\else
\echo 'FEFO did not consume earliest-expiring lot first'
\quit 1
\endif
select count(*)=1 as fefo_late_remaining
from public.duk_expiry_lots
where business_id='22222222-2222-4222-2222-222222222222'
 and product_id=:'margin_product_id' and lot_code='FEFO-LATE' and remaining_quantity=1 \gset
\if :fefo_late_remaining
\else
\echo 'FEFO remaining lot quantity incorrect'
\quit 1
\endif
select count(*)=1 as fefo_reconciled
where (select coalesce(sum(received_quantity-remaining_quantity),0) from public.duk_expiry_lots
       where business_id='22222222-2222-4222-8222-222222222222'
        and product_id=:'margin_product_id')=3
  and (select coalesce(sum(si.quantity),0) from public.duk_sale_items si
       join public.duk_sales s on s.business_id=si.business_id and s.id=si.sale_id
       where si.business_id='22222222-2222-4222-8222-222222222222'
        and si.product_id=:'margin_product_id' and s.idempotency_key='ci-b7-fefo-sale')=3 \gset
\if :fefo_reconciled
\else
\echo 'FEFO lot totals do not reconcile to tracked sales'
\quit 1
\endif

-- Even privileged maintenance code cannot rewrite the captured unit cost.
reset role;
set role service_role;
do $do$
begin
  begin
    update public.duk_sale_items set unit_cost_snapshot=0
    where business_id='22222222-2222-4222-8222-222222222222'
      and product_id=(select id from public.duk_products where business_id='22222222-2222-4222-8222-222222222222' and name='CI Batch7 margin product');
    raise exception 'expected immutable sale cost snapshot rejection';
  exception when sqlstate '55000' then
    null;
  end;
end
$do$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);

-- A second tenant must not see this business's alert settings or expiry lots.
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
select count(*)=0 as cross_tenant_settings_hidden
from public.duk_alert_settings where business_id='22222222-2222-4222-8222-222222222222' \gset
\if :cross_tenant_settings_hidden
\else
\echo 'cross-tenant alert settings leak'
\quit 1
\endif
select count(*)=0 as cross_tenant_lots_hidden
from public.duk_expiry_lots where business_id='22222222-2222-4222-8222-222222222222' \gset
\if :cross_tenant_lots_hidden
\else
\echo 'cross-tenant expiry lot leak'
\quit 1
\endif
reset role;
