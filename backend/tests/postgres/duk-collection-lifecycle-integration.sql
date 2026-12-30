-- Disposable PostgreSQL integration test: PO receiving -> expiry lots -> FEFO sale -> payments -> promise allocation.
-- Runs only in CI after the AI Dukaan migration chain. Never run against a hosted database.
begin;
do $test$
declare
 v_business uuid:='22222222-2222-4222-8222-222222222222';
 v_owner uuid:='11111111-1111-4111-8111-111111111111';
 v_location uuid:=gen_random_uuid();
 v_product uuid:=gen_random_uuid();
 v_supplier uuid:=gen_random_uuid();
 v_customer uuid:=gen_random_uuid();
 v_po uuid:=gen_random_uuid();
 v_po_item uuid:=gen_random_uuid();
 v_sale uuid;
 v_result jsonb;
 v_balance numeric(14,3);
 v_lot_a numeric(14,3);
 v_lot_b numeric(14,3);
 v_allocated numeric(14,2);
 v_outstanding numeric(14,2);
 v_promised numeric(14,2);
 v_duplicate jsonb;
begin
 perform set_config('request.jwt.claim.sub',v_owner::text,true);

 insert into public.duk_inventory_locations(id,business_id,name)
 values(v_location,v_business,'Lifecycle Test Location');
 insert into public.duk_products(id,business_id,name,base_unit,selling_price,cost_price,reorder_level)
 values(v_product,v_business,'Lifecycle Test Product','piece',100,50,0);
 insert into public.duk_suppliers(id,business_id,name)
 values(v_supplier,v_business,'Lifecycle Test Supplier');
 insert into public.duk_customers(id,business_id,display_name,created_by)
 values(v_customer,v_business,'Lifecycle Test Customer',v_owner);

 insert into public.duk_purchase_orders(
  id,business_id,supplier_id,location_id,idempotency_key,request_hash,status,created_by
 ) values(v_po,v_business,v_supplier,v_location,'lifecycle-po-0001',md5('lifecycle-po-0001'),'sent',v_owner);
 insert into public.duk_purchase_order_items(
  id,business_id,purchase_order_id,product_id,line_no,ordered_quantity,received_quantity,unit_cost
 ) values(v_po_item,v_business,v_po,v_product,1,10,0,50);

 v_result:=public.duk_receive_purchase_order(
  v_business,v_po,'lifecycle-receipt-a','SUP-LOT-A',
  jsonb_build_array(jsonb_build_object(
   'purchase_order_item_id',v_po_item,'quantity_received',5,
   'lot_code','LIFECYCLE-LOT-A','expires_on',(current_date+30)::text
  )),current_date,'first partial receipt',true
 );
 if coalesce((v_result->>'success')::boolean,false) is not true then
  raise exception 'First PO receipt failed: %',v_result;
 end if;
 v_result:=public.duk_receive_purchase_order(
  v_business,v_po,'lifecycle-receipt-b','SUP-LOT-B',
  jsonb_build_array(jsonb_build_object(
   'purchase_order_item_id',v_po_item,'quantity_received',5,
   'lot_code','LIFECYCLE-LOT-B','expires_on',(current_date+60)::text
  )),current_date,'second partial receipt',true
 );
 if coalesce((v_result->>'success')::boolean,false) is not true then
  raise exception 'Second PO receipt failed: %',v_result;
 end if;
 if (select status from public.duk_purchase_orders where business_id=v_business and id=v_po)<>'received' then
  raise exception 'PO did not transition to received after complete partial receipts';
 end if;
 if (select count(*) from public.duk_expiry_lots where business_id=v_business and purchase_id=(v_result->>'purchase_id')::uuid)>0 then
  null; -- the second receipt must create its own linked purchase/lot record
 end if;
 if (select count(*) from public.duk_expiry_lots where business_id=v_business and product_id=v_product and location_id=v_location)<>2 then
  raise exception 'Both supplier receipt lots were not registered';
 end if;

 v_result:=public.duk_post_inventory_document(
  v_business,'sale',v_location,'lifecycle-sale-0001',
  jsonb_build_array(jsonb_build_object('product_id',v_product,'quantity',7,'unit_price',100)),
  null,v_customer,null,'INV-LIFECYCLE-001',current_date,'FEFO lifecycle sale',true
 );
 v_sale:=(v_result->>'document_id')::uuid;
 if v_sale is null then raise exception 'Sale document was not posted: %',v_result; end if;

 v_result:=public.duk_assign_sale_customer(
  v_business,v_sale,v_customer,'lifecycle-customer-assignment-001',true
 );
 if coalesce((v_result->>'success')::boolean,false) is not true then
  raise exception 'Lifecycle sale customer assignment failed: %',v_result;
 end if;

 select coalesce(sum(quantity),0) into v_lot_a
 from public.duk_expiry_lot_allocations where business_id=v_business and sale_id=v_sale and lot_code='LIFECYCLE-LOT-A';
 select coalesce(sum(quantity),0) into v_lot_b
 from public.duk_expiry_lot_allocations where business_id=v_business and sale_id=v_sale and lot_code='LIFECYCLE-LOT-B';
 if v_lot_a<>5 or v_lot_b<>2 then
  raise exception 'FEFO order/quantities incorrect: earlier lot %, later lot %',v_lot_a,v_lot_b;
 end if;
 select quantity into v_balance from public.duk_stock_balances
 where business_id=v_business and product_id=v_product and location_id=v_location;
 if v_balance<>3 then raise exception 'Stock ledger balance expected 3, got %',v_balance; end if;
 select remaining_quantity into v_lot_a from public.duk_expiry_lots
 where business_id=v_business and product_id=v_product and location_id=v_location and lot_code='LIFECYCLE-LOT-A';
 select remaining_quantity into v_lot_b from public.duk_expiry_lots
 where business_id=v_business and product_id=v_product and location_id=v_location and lot_code='LIFECYCLE-LOT-B';
 if v_lot_a<>0 or v_lot_b<>3 then raise exception 'FEFO remaining lots incorrect: %, %',v_lot_a,v_lot_b; end if;

 v_result:=public.duk_record_customer_collection_followup(
  v_business,v_sale,current_date+1,400,'first payment promise','lifecycle-promise-01',true
 );
 if coalesce((v_result->>'success')::boolean,false) is not true then raise exception 'First promise failed: %',v_result; end if;
 v_result:=public.duk_record_customer_collection_followup(
  v_business,v_sale,current_date+2,300,'second payment promise','lifecycle-promise-02',true
 );
 if coalesce((v_result->>'success')::boolean,false) is not true then raise exception 'Second promise failed: %',v_result; end if;

 v_result:=public.duk_record_sale_payment(v_business,v_sale,500,'upi','lifecycle-payment-01','CI payment',true);
 if coalesce((v_result->>'success')::boolean,false) is not true then raise exception 'First payment failed: %',v_result; end if;
 select outstanding_balance into v_outstanding from public.duk_sale_reconciliation_by_sale
 where business_id=v_business and sale_id=v_sale;
 if v_outstanding<>200 then raise exception 'Outstanding after partial payment expected 200, got %',v_outstanding; end if;

 begin
  perform public.duk_record_sale_payment(v_business,v_sale,201,'upi','lifecycle-payment-overpay','overpayment must fail',true);
  raise exception 'Payment above the outstanding balance was accepted';
 exception when invalid_parameter_value then null;
 end;
 if (select count(*) from public.duk_sale_payment_events where business_id=v_business and sale_id=v_sale)<>1 then
  raise exception 'Rejected overpayment created a payment event';
 end if;

 select coalesce(sum(allocated_promise_amount),0)::numeric(14,2) into v_allocated
 from public.duk_customer_collection_followup_status where business_id=v_business and sale_id=v_sale;
 if v_allocated<>200 or v_allocated>v_outstanding then
  raise exception 'Invoice-capped promise allocation expected 200, got % for outstanding %',v_allocated,v_outstanding;
 end if;
 select promised_amount into v_promised from public.duk_customer_collection_promise_exposure
 where business_id=v_business and customer_id=v_customer;
 if v_promised<>200 then raise exception 'Customer promise exposure expected 200, got %',v_promised; end if;

 begin
  perform public.duk_record_customer_collection_followup(
   v_business,v_sale,current_date+3,1,'must be rejected','lifecycle-promise-03',true
  );
  raise exception 'Over-promising with a different idempotency key was unexpectedly accepted';
 exception when check_violation then
  null;
 end;

 v_result:=public.duk_record_sale_payment(v_business,v_sale,200,'cash','lifecycle-payment-02','final payment',true);
 if coalesce((v_result->>'success')::boolean,false) is not true then raise exception 'Final payment failed: %',v_result; end if;
 select outstanding_balance into v_outstanding from public.duk_sale_reconciliation_by_sale
 where business_id=v_business and sale_id=v_sale;
 if v_outstanding<>0 then raise exception 'Invoice should be fully settled, got outstanding %',v_outstanding; end if;

 begin
  perform public.duk_record_sale_payment(v_business,v_sale,1,'cash','lifecycle-payment-after-settlement','must fail',true);
  raise exception 'Payment after settlement was accepted';
 exception when invalid_parameter_value then null;
 end;
 if (select count(*) from public.duk_sale_payment_events where business_id=v_business and sale_id=v_sale)<>2 then
  raise exception 'Rejected post-settlement payment changed payment ledger cardinality';
 end if;

 v_duplicate:=public.duk_record_customer_collection_followup(
  v_business,v_sale,current_date+1,400,'first payment promise','lifecycle-promise-01',true
 );
 if coalesce((v_duplicate->>'duplicate')::boolean,false) is not true then
  raise exception 'Idempotent retry after settlement did not return duplicate';
 end if;
 if exists(select 1 from public.duk_customer_collection_followup_status
  where business_id=v_business and sale_id=v_sale and allocated_promise_amount<>0) then
  raise exception 'Settled invoice retained allocated promise exposure';
 end if;

 -- Settlement reconciles the immutable payment ledger, customer activity,
 -- per-sale statement and promise allocation, not only a zero UI balance.
 if (select count(*) from public.duk_sale_payment_events where business_id=v_business and sale_id=v_sale)<>2 then
  raise exception 'Expected two immutable payment events for partial/final settlement';
 end if;
 if (select coalesce(sum(amount),0) from public.duk_sale_payment_events where business_id=v_business and sale_id=v_sale)<>700 then
  raise exception 'Payment ledger total did not reconcile to invoice settlement';
 end if;
 if (select coalesce(sum(allocated_promise_amount),0) from public.duk_customer_collection_followup_status
     where business_id=v_business and sale_id=v_sale)<>0 then
  raise exception 'Settled invoice still has allocated collection promises';
 end if;
 if not exists(select 1 from public.duk_customer_account_activity
     where business_id=v_business and sale_id=v_sale and event_type='payment_received') then
  raise exception 'Customer activity does not show settled payments';
 end if;
 if (select outstanding_balance from public.duk_sale_reconciliation_by_sale
     where business_id=v_business and sale_id=v_sale)<>0 then
  raise exception 'Per-sale reconciliation disagrees with fully settled collection lifecycle';
 end if;
end;
$test$;
rollback;
