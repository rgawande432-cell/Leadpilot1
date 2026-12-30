-- Synthetic integrated opening receipt, sale, partial payment, sale return,
-- refund, ambiguous-commit retries, day-close arithmetic and tenant isolation.
-- Disposable PostgreSQL 17 CI only.
\set ON_ERROR_STOP on
reset role;
insert into public.businesses(id,owner_user_id)
values('55555555-5555-4555-8555-555555555555','11111111-1111-4111-8111-111111111111');
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
insert into public.duk_products(business_id,name,base_unit,sku)
values('55555555-5555-4555-8555-555555555555','CI day-close cement','bag','CI-DAY-CLOSE-01')
returning id as product_id \gset
insert into public.duk_inventory_locations(business_id,name)
values('55555555-5555-4555-8555-555555555555','CI day-close location')
returning id as location_id \gset
insert into public.duk_suppliers(business_id,name)
values('55555555-5555-4555-8555-555555555555','CI day-close supplier')
returning id as supplier_id \gset
select set_config('ci.day_product_id',:'product_id',false);
select set_config('ci.day_location_id',:'location_id',false);
select public.duk_post_inventory_document(
 '55555555-5555-4555-8555-555555555555','purchase',:'location_id','CI-OPENING-STOCK-001',
 jsonb_build_array(jsonb_build_object('product_id',:'product_id','quantity',20,'unit_price',5)),
 :'supplier_id',null,null,'CI-OPENING-COUNT-001',current_date,'Synthetic owner-counted opening stock',true
) as opening_post \gset
select (:'opening_post'::jsonb->>'success')::boolean and (:'opening_post'::jsonb->>'duplicate')::boolean=false as opening_ok \gset
\if :opening_ok
\else
\echo 'opening stock receipt did not post'
\quit 1
\endif
select public.duk_post_inventory_document(
 '55555555-5555-4555-8555-555555555555','purchase',:'location_id','CI-OPENING-STOCK-001',
 jsonb_build_array(jsonb_build_object('product_id',:'product_id','quantity',20,'unit_price',5)),
 :'supplier_id',null,null,'CI-OPENING-COUNT-001',current_date,'Synthetic owner-counted opening stock',true
) as opening_replay \gset
select (:'opening_replay'::jsonb->>'duplicate')::boolean as opening_duplicate \gset
\if :opening_duplicate
\else
\echo 'opening receipt replay duplicated or was not recognized'
\quit 1
\endif
select public.duk_post_inventory_document(
 '55555555-5555-4555-8555-555555555555','sale',:'location_id','CI-DAY-CLOSE-SALE-001',
 jsonb_build_array(jsonb_build_object('product_id',:'product_id','quantity',6,'unit_price',10)),
 null,null,null,'CI-DAY-SALE-001',current_date,'Synthetic sale',true
) as sale_post \gset
select (:'sale_post'::jsonb->>'document_id') as sale_id \gset
select (:'sale_post'::jsonb->>'success')::boolean as sale_ok \gset
\if :sale_ok
\else
\echo 'sale posting failed'
\quit 1
\endif
select public.duk_record_sale_payment(
 '55555555-5555-4555-8555-555555555555',:'sale_id',40,'upi','CI-DAY-CLOSE-PAY-001','CI-UPI-001',true
) as payment_post \gset
select (:'payment_post'::jsonb->>'payment_id') as payment_id \gset
select set_config('ci.day_payment_id',:'payment_id',false);
select public.duk_record_sale_payment(
 '55555555-5555-4555-8555-555555555555',:'sale_id',40,'upi','CI-DAY-CLOSE-PAY-001','CI-UPI-001',true
) as payment_replay \gset
select (:'payment_replay'::jsonb->>'duplicate')::boolean as payment_duplicate \gset
\if :payment_duplicate
\else
\echo 'ambiguous-commit payment replay not idempotent'
\quit 1
\endif
select public.duk_record_sale_payment_refund(
 '55555555-5555-4555-8555-555555555555',:'payment_id',10,'Synthetic partial refund',
 'CI-DAY-CLOSE-REFUND-001','CI-REFUND-001',true
) as refund_post \gset
select public.duk_record_sale_payment_refund(
 '55555555-5555-4555-8555-555555555555',:'payment_id',10,'Synthetic partial refund',
 'CI-DAY-CLOSE-REFUND-001','CI-REFUND-001',true
) as refund_replay \gset
select (:'refund_replay'::jsonb->>'duplicate')::boolean as refund_duplicate \gset
\if :refund_duplicate
\else
\echo 'ambiguous-commit refund replay not idempotent'
\quit 1
\endif
-- Reject a second refund above the original payment's remaining refundable amount.
do $refund_cap$
begin
 begin
  perform public.duk_record_sale_payment_refund(
   '55555555-5555-4555-8555-555555555555',current_setting('ci.day_payment_id')::uuid,
   31,'Over-refund must fail','CI-DAY-CLOSE-OVERREFUND-001','CI-OVERREFUND-001',true);
  raise exception 'Refund above the remaining payment amount was accepted';
 exception when invalid_parameter_value then null;
 end;
 if (select count(*) from public.duk_sale_payment_refund_events
     where business_id='55555555-5555-4555-8555-555555555555'
      and payment_id=current_setting('ci.day_payment_id')::uuid)<>1 then
  raise exception 'Rejected over-refund changed immutable refund ledger cardinality';
 end if;
end
$refund_cap$;

select public.duk_post_inventory_document(
 '55555555-5555-4555-8555-555555555555','sale_return',:'location_id','CI-DAY-CLOSE-RETURN-001',
 jsonb_build_array(jsonb_build_object('product_id',:'product_id','quantity',2,'unit_price',10)),
 null,:'sale_id','Synthetic customer return','CI-RETURN-001',current_date,'Synthetic sale return',true
) as return_post \gset
select (:'return_post'::jsonb->>'success')::boolean as return_ok \gset
\if :return_ok
\else
\echo 'sale return posting failed'
\quit 1
\endif
select public.duk_post_inventory_document(
 '55555555-5555-4555-8555-555555555555','sale_return',:'location_id','CI-DAY-CLOSE-RETURN-001',
 jsonb_build_array(jsonb_build_object('product_id',:'product_id','quantity',2,'unit_price',10)),
 null,:'sale_id','Synthetic customer return','CI-RETURN-001',current_date,'Synthetic sale return',true
) as return_replay \gset
select (:'return_replay'::jsonb->>'duplicate')::boolean as return_duplicate \gset
\if :return_duplicate
\else
\echo 'ambiguous-commit sale return replay not idempotent'
\quit 1
\endif
-- Stock close: opening 20 - sale 6 + return 2 = 16.
do $stock_close$
declare v_balance numeric(14,3); v_ledger numeric(14,3);
begin
 select quantity into v_balance from public.duk_stock_balances
 where business_id='55555555-5555-4555-8555-555555555555'
 and product_id=current_setting('ci.day_product_id')::uuid
 and location_id=current_setting('ci.day_location_id')::uuid;
 select coalesce(sum(quantity_delta),0) into v_ledger from public.duk_stock_movements
 where business_id='55555555-5555-4555-8555-555555555555'
 and product_id=current_setting('ci.day_product_id')::uuid
 and location_id=current_setting('ci.day_location_id')::uuid;
 if v_balance<>16 or v_ledger<>16 then
  raise exception 'stock close expected 16; balance %, ledger %',v_balance,v_ledger;
 end if;
 if (select count(*) from public.duk_purchases where business_id='55555555-5555-4555-8555-555555555555' and idempotency_key='CI-OPENING-STOCK-001')<>1 then
  raise exception 'opening stock retry duplicated receipt';
 end if;
 if (select count(*) from public.duk_sales_returns where business_id='55555555-5555-4555-8555-555555555555' and idempotency_key='CI-DAY-CLOSE-RETURN-001')<>1 then
  raise exception 'sale return retry duplicated document';
 end if;
end
$stock_close$;
-- Financial close: net sales 40; net receipts 30; outstanding 10.
do $financial_close$
declare v record;
begin
 select * into v from public.duk_sale_reconciliation_summary
 where business_id='55555555-5555-4555-8555-555555555555';
 if not found then raise exception 'owner cannot read sale reconciliation'; end if;
 if v.sale_amount<>60 or v.sales_returns_total<>20 or v.net_sales<>40
 or v.payments_received<>40 or v.refunds_total<>10 or v.net_received<>30
 or v.outstanding_balance<>10 or v.customer_credit<>0
 or v.sales_return_count<>1 or v.payment_count<>1 or v.refund_count<>1 then
  raise exception 'financial close mismatch: sale %, returns %, net sales %, paid %, refunds %, net %, due %, credit %',
   v.sale_amount,v.sales_returns_total,v.net_sales,v.payments_received,v.refunds_total,
   v.net_received,v.outstanding_balance,v.customer_credit;
 end if;
end
$financial_close$;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
do $tenant_guard$
begin
 if exists(select 1 from public.duk_stock_balances where business_id='55555555-5555-4555-8555-555555555555') then raise exception 'Owner B reads Owner A stock'; end if;
 if exists(select 1 from public.duk_sale_reconciliation_summary where business_id='55555555-5555-4555-8555-555555555555') then raise exception 'Owner B reads Owner A reconciliation'; end if;
 if exists(select 1 from public.duk_sale_payment_events where business_id='55555555-5555-4555-8555-555555555555') then raise exception 'Owner B reads Owner A payments'; end if;
 if exists(select 1 from public.duk_sale_payment_refund_events where business_id='55555555-5555-4555-8555-555555555555') then raise exception 'Owner B reads Owner A refunds'; end if;
 begin
  perform public.duk_record_sale_payment_refund('55555555-5555-4555-8555-555555555555',
   current_setting('ci.day_payment_id')::uuid,1,'foreign owner attempt','CI-FOREIGN-REFUND-001','',true);
  raise exception 'Owner B refunded Owner A payment';
 exception when insufficient_privilege then null;
 end;
end
$tenant_guard$;
reset role;
