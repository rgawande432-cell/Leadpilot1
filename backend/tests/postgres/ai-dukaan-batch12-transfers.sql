-- Batch 12 atomic transfer integration tests. Disposable CI PostgreSQL only.
\set ON_ERROR_STOP on
begin;
select set_config('ci.transfer_business','22222222-2222-4222-8222-222222222222',true);
select set_config('ci.transfer_product',gen_random_uuid()::text,true);
select set_config('ci.transfer_source',gen_random_uuid()::text,true);
select set_config('ci.transfer_destination',gen_random_uuid()::text,true);

insert into public.duk_products(id,business_id,name,base_unit)
values (current_setting('ci.transfer_product')::uuid,current_setting('ci.transfer_business')::uuid,'CI transfer product','bag');
insert into public.duk_suppliers(business_id,name)
values(current_setting('ci.transfer_business')::uuid,'CI transfer supplier');
insert into public.duk_inventory_locations(id,business_id,name)
values
 (current_setting('ci.transfer_source')::uuid,current_setting('ci.transfer_business')::uuid,'CI transfer source'),
 (current_setting('ci.transfer_destination')::uuid,current_setting('ci.transfer_business')::uuid,'CI transfer destination');

set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);

-- Owner approval is a mandatory server-side gate, including SQL NULL.
do $null_confirmation$
begin
  begin
    perform public.duk_post_stock_transfer(
      current_setting('ci.transfer_business')::uuid,
      current_setting('ci.transfer_source')::uuid,
      current_setting('ci.transfer_destination')::uuid,
      'ci-transfer-null-approval',
      jsonb_build_array(jsonb_build_object('product_id',current_setting('ci.transfer_product'),'quantity',2)),
      null
    );
    raise exception 'NULL owner confirmation unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
end
$null_confirmation$;

-- SQL NULL lines must fail validation and create no transfer header.
do $null_lines$
begin
  begin
    perform public.duk_post_stock_transfer(
      current_setting('ci.transfer_business')::uuid,
      current_setting('ci.transfer_source')::uuid,
      current_setting('ci.transfer_destination')::uuid,
      'ci-transfer-null-lines',
      null,
      true
    );
    raise exception 'NULL transfer lines unexpectedly succeeded';
  exception when invalid_parameter_value then null;
  end;
  if exists(select 1 from public.duk_stock_transfers
    where business_id=current_setting('ci.transfer_business')::uuid
      and idempotency_key='ci-transfer-null-lines') then
    raise exception 'NULL transfer lines created a transfer header';
  end if;
end
$null_lines$;

-- Owner approval is a mandatory server-side gate.
do $test$
begin
  begin
    perform public.duk_post_stock_transfer(
      current_setting('ci.transfer_business')::uuid,
      current_setting('ci.transfer_source')::uuid,
      current_setting('ci.transfer_destination')::uuid,
      'ci-transfer-no-approval',
      jsonb_build_array(jsonb_build_object('product_id',current_setting('ci.transfer_product'),'quantity',2)),
      false
    );
    raise exception 'unapproved transfer unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
end
$test$;

select public.duk_post_inventory_document(
 current_setting('ci.transfer_business')::uuid,'purchase',
 current_setting('ci.transfer_source')::uuid,'ci-transfer-seed-0001',
 jsonb_build_array(jsonb_build_object('product_id',current_setting('ci.transfer_product'),'quantity',10,'unit_cost',1)),
 (select id from public.duk_suppliers where business_id=current_setting('ci.transfer_business')::uuid and name='CI transfer supplier'),
 null,null,null,current_date,'',true
);

select public.duk_post_stock_transfer(
 current_setting('ci.transfer_business')::uuid,
 current_setting('ci.transfer_source')::uuid,
 current_setting('ci.transfer_destination')::uuid,
 'ci-transfer-atomic-0001',
 jsonb_build_array(jsonb_build_object('product_id',current_setting('ci.transfer_product'),'quantity',4)),
 true
) as transfer_result \gset

do $test$
declare
  v_source numeric;
  v_destination numeric;
  v_out numeric;
  v_in numeric;
  v_transfer_id uuid;
begin
  select quantity into v_source from public.duk_stock_balances
   where business_id=current_setting('ci.transfer_business')::uuid
     and product_id=current_setting('ci.transfer_product')::uuid
     and location_id=current_setting('ci.transfer_source')::uuid;
  select quantity into v_destination from public.duk_stock_balances
   where business_id=current_setting('ci.transfer_business')::uuid
     and product_id=current_setting('ci.transfer_product')::uuid
     and location_id=current_setting('ci.transfer_destination')::uuid;
  if v_source <> 6 or v_destination <> 4 then
    raise exception 'transfer balances mismatch: source %, destination %',v_source,v_destination;
  end if;
  select id into v_transfer_id from public.duk_stock_transfers
   where business_id=current_setting('ci.transfer_business')::uuid
     and idempotency_key='ci-transfer-atomic-0001';
  select coalesce(sum(quantity_delta),0) into v_out from public.duk_stock_movements
   where transaction_id=(select source_transaction_id from public.duk_stock_transfers where id=v_transfer_id);
  select coalesce(sum(quantity_delta),0) into v_in from public.duk_stock_movements
   where transaction_id=(select destination_transaction_id from public.duk_stock_transfers where id=v_transfer_id);
  if v_out <> -4 or v_in <> 4 then raise exception 'paired transfer ledger is not balanced'; end if;
end
$test$;

-- Same key/same payload is a no-op; changed payload under same key is rejected.
select public.duk_post_stock_transfer(
 current_setting('ci.transfer_business')::uuid,current_setting('ci.transfer_source')::uuid,
 current_setting('ci.transfer_destination')::uuid,'ci-transfer-atomic-0001',
 jsonb_build_array(jsonb_build_object('product_id',current_setting('ci.transfer_product'),'quantity',4)),true
) as duplicate_result \gset
select 1 / ((:'duplicate_result'::jsonb->>'duplicate')::boolean::integer);
do $test$
begin
 begin
   perform public.duk_post_stock_transfer(
    current_setting('ci.transfer_business')::uuid,current_setting('ci.transfer_source')::uuid,
    current_setting('ci.transfer_destination')::uuid,'ci-transfer-atomic-0001',
    jsonb_build_array(jsonb_build_object('product_id',current_setting('ci.transfer_product'),'quantity',3)),true
   );
   raise exception 'changed payload reused transfer key';
 exception when invalid_parameter_value then null;
 end;
end
$test$;

-- Insufficient source stock must roll back header, both ledger legs and balances.
do $test$
begin
 begin
  perform public.duk_post_stock_transfer(
   current_setting('ci.transfer_business')::uuid,current_setting('ci.transfer_source')::uuid,
   current_setting('ci.transfer_destination')::uuid,'ci-transfer-insufficient-01',
   jsonb_build_array(jsonb_build_object('product_id',current_setting('ci.transfer_product'),'quantity',999)),true
  );
  raise exception 'insufficient stock transfer unexpectedly succeeded';
 exception when check_violation then null;
 end;
 if exists(select 1 from public.duk_stock_transfers
   where business_id=current_setting('ci.transfer_business')::uuid
     and idempotency_key='ci-transfer-insufficient-01') then
   raise exception 'failed transfer header was not rolled back';
 end if;
end
$test$;

-- Inactive/foreign or nonexistent destination cannot be used.
do $test$
begin
 begin
  perform public.duk_post_stock_transfer(
   current_setting('ci.transfer_business')::uuid,current_setting('ci.transfer_source')::uuid,
   '00000000-0000-4000-8000-000000000099'::uuid,'ci-transfer-foreign-01',
   jsonb_build_array(jsonb_build_object('product_id',current_setting('ci.transfer_product'),'quantity',1)),true
  );
  raise exception 'foreign destination unexpectedly accepted';
 exception when invalid_parameter_value then null;
 end;
end
$test$;

reset role;
rollback;
