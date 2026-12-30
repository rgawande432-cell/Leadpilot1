-- Adversarial owner-isolation checks using the two real tenants seeded by bootstrap.sql.
-- Disposable PostgreSQL only. Each call intentionally targets Owner A's business as Owner B.
\set ON_ERROR_STOP on
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);

-- Direct table-write paths used by the browser must remain tenant-scoped by RLS.
-- Owner B must not create products, locations, customer records, or alert settings
-- for Owner A even when authenticated has INSERT/UPDATE table grants.
do $direct_write_isolation$
begin
  begin
    insert into public.duk_products(business_id,name,sku)
    values('22222222-2222-4222-8222-222222222222','Foreign product','B-FOREIGN-PRODUCT');
    raise exception 'Owner B inserted a product into Owner A business';
  exception when sqlstate '42501' then null;
  end;

  begin
    insert into public.duk_inventory_locations(business_id,name)
    values('22222222-2222-4222-8222-222222222222','Foreign warehouse');
    raise exception 'Owner B inserted a location into Owner A business';
  exception when sqlstate '42501' then null;
  end;

  begin
    insert into public.duk_customers(business_id,display_name,created_by)
    values('22222222-2222-4222-8222-222222222222','Foreign customer',
      '33333333-3333-4333-8333-333333333333');
    raise exception 'Owner B inserted a customer into Owner A business';
  exception when sqlstate '42501' then null;
  end;

  begin
    insert into public.duk_alert_settings(business_id,low_stock_multiplier)
    values('22222222-2222-4222-8222-222222222222',2)
    on conflict (business_id) do update
      set low_stock_multiplier=excluded.low_stock_multiplier;
    raise exception 'Owner B upserted alert settings for Owner A business';
  exception when sqlstate '42501' then null;
  end;

  if exists(select 1 from public.duk_products
      where business_id='22222222-2222-4222-8222-222222222222'
        and sku='B-FOREIGN-PRODUCT') then
    raise exception 'Foreign product write persisted despite RLS rejection';
  end if;
  if exists(select 1 from public.duk_inventory_locations
      where business_id='22222222-2222-4222-8222-222222222222'
        and name='Foreign warehouse') then
    raise exception 'Foreign location write persisted despite RLS rejection';
  end if;
  if exists(select 1 from public.duk_customers
      where business_id='22222222-2222-4222-8222-222222222222'
        and display_name='Foreign customer') then
    raise exception 'Foreign customer write persisted despite RLS rejection';
  end if;
end;
$direct_write_isolation$;


do $test$
begin
  if has_function_privilege('authenticated','public.duk_post_stock_transaction(uuid,uuid,text,text,jsonb)','EXECUTE') then
    raise exception 'authenticated unexpectedly retains direct stock-posting EXECUTE privilege';
  end if;

  -- Core stock posting must reject a foreign business before validating location or products.
  begin
    perform public.duk_post_stock_transaction(
      '22222222-2222-4222-8222-222222222222',
      '00000000-0000-4000-8000-000000000001',
      'b-owner-stock-001','purchase','[]'::jsonb
    );
    raise exception 'Owner B posted stock to Owner A business';
  exception when sqlstate '42501' then null;
  end;

  -- PO creation must reject foreign business before supplier/location/product lookups.
  begin
    perform public.duk_create_purchase_order(
      '22222222-2222-4222-8222-222222222222',
      '00000000-0000-4000-8000-000000000002',
      '00000000-0000-4000-8000-000000000003',
      'b-owner-po-create-001','[]'::jsonb,null,'foreign tenant attempt',true
    );
    raise exception 'Owner B created a PO for Owner A business';
  exception when sqlstate '42501' then null;
  end;

  -- PO transition must reject foreign business before resolving the PO identifier.
  begin
    perform public.duk_transition_purchase_order(
      '22222222-2222-4222-8222-222222222222',
      '00000000-0000-4000-8000-000000000004','cancel',true
    );
    raise exception 'Owner B transitioned a PO in Owner A business';
  exception when sqlstate '42501' then null;
  end;

  -- Payment RPC must reject foreign business before sale lookup or ledger insertion.
  begin
    perform public.duk_record_sale_payment(
      '22222222-2222-4222-8222-222222222222',
      '00000000-0000-4000-8000-000000000005',
      1,'cash','b-owner-payment-001','foreign tenant attempt',true
    );
    raise exception 'Owner B recorded payment for Owner A business';
  exception when sqlstate '42501' then null;
  end;

  -- Collection follow-up RPC must reject foreign business before invoice lookup.
  begin
    perform public.duk_record_customer_collection_followup(
      '22222222-2222-4222-8222-222222222222',
      '00000000-0000-4000-8000-000000000006',
      current_date,1,'foreign tenant attempt','b-owner-followup-001',true
    );
    raise exception 'Owner B recorded collection follow-up for Owner A business';
  exception when sqlstate '42501' then null;
  end;

  -- Sale document RPC is the authorized path that can reach the FEFO sale-item trigger.
  -- A foreign owner must be rejected before any sale row or FEFO allocation is created.
  begin
    perform public.duk_post_inventory_document(
      '22222222-2222-4222-8222-222222222222',
      'sale',
      '00000000-0000-4000-8000-000000000007',
      'b-owner-fefo-sale-001',
      jsonb_build_array(jsonb_build_object(
        'product_id','00000000-0000-4000-8000-000000000008',
        'quantity',1,'unit_price',1
      )),
      null,null,null,null,current_date,'foreign FEFO sale attempt',true
    );
    raise exception 'Owner B posted a sale that could invoke Owner A FEFO trigger';
  exception when sqlstate '42501' then null;
  end;

  -- Defense in depth: authenticated clients cannot directly insert sale items,
  -- invoke the trigger function, or forge FEFO allocation audit rows.
  if has_table_privilege('authenticated','public.duk_sale_items','INSERT') then
    raise exception 'authenticated unexpectedly has direct sale-item INSERT privilege';
  end if;
  if has_function_privilege('authenticated','public.duk_consume_expiry_lots_fefo()','EXECUTE') then
    raise exception 'authenticated unexpectedly has FEFO trigger-function EXECUTE privilege';
  end if;
  if has_table_privilege('authenticated','public.duk_expiry_lot_allocations','INSERT') then
    raise exception 'authenticated unexpectedly has FEFO allocation INSERT privilege';
  end if;

  -- Reporting views must not reveal Owner A collection data to Owner B.
  if (select count(*) from public.duk_customer_account_activity
      where business_id='22222222-2222-4222-8222-222222222222') <> 0 then
    raise exception 'Foreign owner can read customer account activity';
  end if;
  if (select count(*) from public.duk_customer_receivables_aging
      where business_id='22222222-2222-4222-8222-222222222222') <> 0 then
    raise exception 'Foreign owner can read receivables aging';
  end if;
  if (select count(*) from public.duk_customer_collection_worklist
      where business_id='22222222-2222-4222-8222-222222222222') <> 0 then
    raise exception 'Foreign owner can read collection worklist';
  end if;
  if (select count(*) from public.duk_customer_collection_promise_portfolio
      where business_id='22222222-2222-4222-8222-222222222222') <> 0 then
    raise exception 'Foreign owner can read collection promise portfolio';
  end if;
  if (select count(*) from public.duk_customer_collection_promise_recovery_summary
      where business_id='22222222-2222-4222-8222-222222222222') <> 0 then
    raise exception 'Foreign owner can read collection recovery summary';
  end if;
end;
$test$;

-- A NULL document type must be rejected explicitly (SQL NULL semantics must not
-- let it fall through to the manual-adjustment branch). The validation occurs
-- before location/product checks or any document/ledger writes.
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
do $null_document_type$
begin
  begin
    perform public.duk_post_inventory_document(
      '22222222-2222-4222-8222-222222222222',
      null,
      null,
      'a-null-document-type-001',
      '[]'::jsonb,
      null,null,'invalid null type',null,current_date,'null document type regression',true
    );
    raise exception 'NULL document type was accepted';
  exception when sqlstate '22023' then null;
  end;
end;
$null_document_type$;

-- The rightful owner is also denied the raw ledger primitive.
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
do $owner$
begin
  begin
    perform public.duk_post_stock_transaction('22222222-2222-4222-8222-222222222222','00000000-0000-4000-8000-000000000001','a-owner-direct-purchase','purchase','[]'::jsonb);
    raise exception 'Owner A called raw purchase posting directly';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.duk_post_stock_transaction('22222222-2222-4222-8222-222222222222','00000000-0000-4000-8000-000000000001','a-owner-direct-sale','sale','[]'::jsonb);
    raise exception 'Owner A called raw sale posting directly';
  exception when insufficient_privilege then null;
  end;
end;
$owner$;

reset role;

-- The internal stock-ledger primitive is service-role-only. It must still reject
-- SQL NULL and non-array payloads rather than accepting an empty transaction.
set role service_role;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
do $stock_lines_guard$
begin
  begin
    perform public.duk_post_stock_transaction(
      '22222222-2222-4222-8222-222222222222',
      null,
      'a-null-stock-lines-001',
      'purchase',
      null
    );
    raise exception 'NULL stock transaction lines were accepted';
  exception when sqlstate '22023' then null;
  end;
  begin
    perform public.duk_post_stock_transaction(
      '22222222-2222-4222-8222-222222222222',
      null,
      'a-object-stock-lines-001',
      'purchase',
      '{}'::jsonb
    );
    raise exception 'Non-array stock transaction lines were accepted';
  exception when sqlstate '22023' then null;
  end;
  if exists(select 1 from public.duk_stock_transactions
      where business_id='22222222-2222-4222-8222-222222222222'
        and idempotency_key in ('a-null-stock-lines-001','a-object-stock-lines-001')) then
    raise exception 'Invalid stock transaction payload created a ledger header';
  end if;
end;
$stock_lines_guard$;
reset role;


-- Catalog-wide guard: every exposed AI Dukaan SECURITY DEFINER function must
-- pin search_path and must never be executable by anon/PUBLIC.
-- Run as authenticated in disposable CI so this verifies effective grants.
set role authenticated;
do $definer_audit$
declare
  v_function record;
begin
  for v_function in
    select p.oid, p.oid::regprocedure::text as signature, p.proconfig
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public'
      and p.proname like 'duk\_%' escape '\'
      and p.prosecdef
  loop
    if v_function.proconfig is null
       or not exists (
         select 1 from unnest(v_function.proconfig) cfg
         where cfg like 'search_path=%'
       ) then
      raise exception 'SECURITY DEFINER function has no pinned search_path: %',
        v_function.signature;
    end if;

    if has_function_privilege('anon',v_function.oid,'EXECUTE') then
      raise exception 'anon/PUBLIC can execute SECURITY DEFINER function: %',
        v_function.signature;
    end if;

    -- Authenticated EXECUTE is limited to the explicit owner-facing RPC allowlist.
    if has_function_privilege('authenticated',v_function.oid,'EXECUTE')
       and not (v_function.oid = any (array[
         to_regprocedure('public.duk_post_inventory_document(uuid,text,uuid,text,jsonb,uuid,uuid,text,text,date,text,boolean)'),
         to_regprocedure('public.duk_create_purchase_order(uuid,uuid,uuid,text,jsonb,date,text,boolean)'),
         to_regprocedure('public.duk_transition_purchase_order(uuid,uuid,text,boolean)'),
         to_regprocedure('public.duk_receive_purchase_order(uuid,uuid,text,text,jsonb,date,text,boolean)'),
         to_regprocedure('public.duk_post_stock_transfer(uuid,uuid,uuid,text,jsonb,boolean)'),
         to_regprocedure('public.duk_register_expiry_lot(uuid,uuid,uuid,text,numeric,date,text)'),
         to_regprocedure('public.duk_post_stock_count(uuid,uuid,uuid,numeric,numeric,text,boolean)'),
         to_regprocedure('public.duk_acknowledge_low_stock_alert(uuid,uuid,uuid,text)'),
         to_regprocedure('public.duk_record_sale_payment(uuid,uuid,numeric,text,text,text,boolean)'),
         to_regprocedure('public.duk_record_sale_payment_refund(uuid,uuid,numeric,text,text,text,boolean)'),
         to_regprocedure('public.duk_assign_sale_customer(uuid,uuid,uuid,text,boolean)'),
         to_regprocedure('public.duk_record_customer_collection_followup(uuid,uuid,date,numeric,text,text,boolean)'),
         to_regprocedure('public.duk_business_has_permission(uuid,text)'),
         to_regprocedure('public.duk_manage_staff_membership(uuid,uuid,text,boolean)')
       ]::regprocedure[])) then
      raise exception 'authenticated has unapproved SECURITY DEFINER EXECUTE privilege: %',
        v_function.signature;
    end if;
  end loop;

  -- Every approved owner-facing RPC must exist and remain callable by authenticated.
  if exists (
    select 1
    from unnest(array[
      to_regprocedure('public.duk_post_inventory_document(uuid,text,uuid,text,jsonb,uuid,uuid,text,text,date,text,boolean)'),
      to_regprocedure('public.duk_create_purchase_order(uuid,uuid,uuid,text,jsonb,date,text,boolean)'),
      to_regprocedure('public.duk_transition_purchase_order(uuid,uuid,text,boolean)'),
      to_regprocedure('public.duk_receive_purchase_order(uuid,uuid,text,text,jsonb,date,text,boolean)'),
      to_regprocedure('public.duk_post_stock_transfer(uuid,uuid,uuid,text,jsonb,boolean)'),
      to_regprocedure('public.duk_register_expiry_lot(uuid,uuid,uuid,text,numeric,date,text)'),
      to_regprocedure('public.duk_post_stock_count(uuid,uuid,uuid,numeric,numeric,text,boolean)'),
      to_regprocedure('public.duk_acknowledge_low_stock_alert(uuid,uuid,uuid,text)'),
      to_regprocedure('public.duk_record_sale_payment(uuid,uuid,numeric,text,text,text,boolean)'),
      to_regprocedure('public.duk_record_sale_payment_refund(uuid,uuid,numeric,text,text,text,boolean)'),
      to_regprocedure('public.duk_assign_sale_customer(uuid,uuid,uuid,text,boolean)'),
      to_regprocedure('public.duk_record_customer_collection_followup(uuid,uuid,date,numeric,text,text,boolean)'),
      to_regprocedure('public.duk_business_has_permission(uuid,text)'),
      to_regprocedure('public.duk_manage_staff_membership(uuid,uuid,text,boolean)')
    ]::regprocedure[]) as approved(oid)
    where approved.oid is null
       or not has_function_privilege('authenticated',approved.oid,'EXECUTE')
  ) then
    raise exception 'Approved owner-facing SECURITY DEFINER RPC is missing or not executable by authenticated';
  end if;
end;
$definer_audit$;
reset role;


-- Effective privilege matrix: anonymous has no AI Dukaan inventory/finance reads.
reset role;
set role anon;
do $anon_matrix$
begin
 if has_table_privilege('anon','public.duk_stock_balances','SELECT')
    or has_table_privilege('anon','public.duk_stock_movements','SELECT')
    or has_table_privilege('anon','public.duk_expiry_lots','SELECT')
    or has_table_privilege('anon','public.duk_customer_collection_worklist','SELECT') then
  raise exception 'anon has an AI Dukaan inventory or collection read grant';
 end if;
end
$anon_matrix$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
do $owner_read_matrix$
begin
 if not has_table_privilege('authenticated','public.duk_stock_balances','SELECT')
    or not has_table_privilege('authenticated','public.duk_stock_movements','SELECT')
    or not has_table_privilege('authenticated','public.duk_expiry_lots','SELECT') then
  raise exception 'authenticated owner-facing inventory reads are not granted';
 end if;
end
$owner_read_matrix$;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
do $foreign_read_matrix$
begin
 if exists(select 1 from public.duk_products where business_id='22222222-2222-4222-8222-222222222222')
    or exists(select 1 from public.duk_inventory_locations where business_id='22222222-2222-4222-8222-222222222222')
    or exists(select 1 from public.duk_stock_balances where business_id='22222222-2222-4222-8222-222222222222')
    or exists(select 1 from public.duk_stock_movements where business_id='22222222-2222-4222-8222-222222222222')
    or exists(select 1 from public.duk_expiry_lots where business_id='22222222-2222-4222-8222-222222222222')
    or exists(select 1 from public.duk_customer_collection_worklist where business_id='22222222-2222-4222-8222-222222222222')
    or exists(select 1 from public.duk_customer_collection_followup_status where business_id='22222222-2222-4222-8222-222222222222') then
  raise exception 'Owner B can read Owner A data in expanded inventory/collection matrix';
 end if;
 begin
  perform public.duk_post_stock_transfer('22222222-2222-4222-8222-222222222222',
   '00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002',
   'B-FOREIGN-TRANSFER-MATRIX','[{"product_id":"00000000-0000-4000-8000-000000000003","quantity":1}]'::jsonb,true);
  raise exception 'Owner B posted a foreign stock transfer';
 exception when insufficient_privilege then null;
 end;
 begin
  perform public.duk_post_stock_count('22222222-2222-4222-8222-222222222222',
   '00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000003',
   0,1,'B-FOREIGN-COUNT-MATRIX',true);
  raise exception 'Owner B posted a foreign stock count';
 exception when insufficient_privilege then null;
 end;
end
$foreign_read_matrix$;
reset role;
