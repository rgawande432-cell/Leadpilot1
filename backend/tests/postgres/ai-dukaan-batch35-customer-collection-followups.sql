-- Batch 35 collection follow-up append-only, owner and tenant security checks; disposable PostgreSQL only.
\set ON_ERROR_STOP on
do $$
begin
 if not exists(select 1 from information_schema.tables where table_schema='public' and table_name='duk_customer_collection_followups') then
  raise exception 'collection follow-up table missing';
 end if;
 if not has_table_privilege('authenticated','public.duk_customer_collection_followups','SELECT')
  or has_table_privilege('authenticated','public.duk_customer_collection_followups','INSERT')
  or has_table_privilege('authenticated','public.duk_customer_collection_followups','UPDATE')
  or has_table_privilege('authenticated','public.duk_customer_collection_followups','DELETE')
  or has_table_privilege('anon','public.duk_customer_collection_followups','SELECT') then
  raise exception 'collection follow-ups must be authenticated read-only';
 end if;
 if not has_function_privilege('authenticated',
  'public.duk_record_customer_collection_followup(uuid,uuid,date,numeric,text,text,boolean)','EXECUTE')
  or has_function_privilege('anon',
  'public.duk_record_customer_collection_followup(uuid,uuid,date,numeric,text,text,boolean)','EXECUTE') then
  raise exception 'follow-up RPC grants are incorrect';
 end if;
 if not exists(select 1 from pg_trigger where tgname='duk_customer_collection_followup_immutable' and not tgisinternal) then
  raise exception 'follow-up immutability trigger missing';
 end if;
 if not exists(select 1 from pg_class where oid='public.duk_customer_collection_followups'::regclass and relrowsecurity) then
  raise exception 'follow-up RLS is not enabled';
 end if;
end $$;
-- Create a dedicated, sufficiently funded disposable invoice for Batch35 concurrency.
-- It must not reuse the historical b250... invoice exercised by earlier batches.
do $fixture$
declare
 v_business uuid:='22222222-2222-4222-8222-222222222222';
 v_owner uuid:='11111111-1111-4111-8111-111111111111';
 v_location uuid:=gen_random_uuid();
 v_product uuid:=gen_random_uuid();
 v_supplier uuid:=gen_random_uuid();
 v_customer uuid:=gen_random_uuid();
 v_result jsonb;
 v_sale uuid;
begin
 perform set_config('request.jwt.claim.sub',v_owner::text,true);
 insert into public.duk_inventory_locations(id,business_id,name)
 values(v_location,v_business,'Batch35 Isolated Location');
 insert into public.duk_products(id,business_id,name,base_unit,selling_price,cost_price,reorder_level)
 values(v_product,v_business,'Batch35 Isolated Product','piece',10,5,0);
 insert into public.duk_suppliers(id,business_id,name)
 values(v_supplier,v_business,'Batch35 Isolated Supplier');
 insert into public.duk_supplier_products(business_id,supplier_id,product_id,last_cost)
 values(v_business,v_supplier,v_product,5);
 insert into public.duk_customers(id,business_id,display_name,created_by)
 values(v_customer,v_business,'Batch35 Isolated Customer',v_owner);
 v_result:=public.duk_post_inventory_document(
  v_business,'purchase',v_location,'batch35-fixture-purchase-001',
  jsonb_build_array(jsonb_build_object('product_id',v_product,'quantity',20,'unit_price',5)),
  v_supplier,null,null,'B35-SEED-001',current_date,'Batch35 disposable stock seed',true
 );
 if coalesce((v_result->>'success')::boolean,false) is not true then
  raise exception 'Batch35 disposable stock seed failed: %',v_result;
 end if;
 v_result:=public.duk_post_inventory_document(
  v_business,'sale',v_location,'batch35-fixture-sale-001',
  jsonb_build_array(jsonb_build_object('product_id',v_product,'quantity',10,'unit_price',10)),
  null,null,null,'B35-ISOLATED-001',current_date,'Batch35 isolated invoice',true
 );
 if coalesce((v_result->>'success')::boolean,false) is not true then
  raise exception 'Batch35 disposable invoice failed: %',v_result;
 end if;
 v_sale:=(v_result->>'document_id')::uuid;
 v_result:=public.duk_assign_sale_customer(
  v_business,v_sale,v_customer,'batch35-fixture-customer-001',true
 );
 if coalesce((v_result->>'success')::boolean,false) is not true then
  raise exception 'Batch35 disposable customer assignment failed: %',v_result;
 end if;
end;
$fixture$;
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
do $$ begin
 if exists(select 1 from public.duk_customer_collection_followups where business_id<>'22222222-2222-4222-8222-222222222222') then
  raise exception 'owner received another tenant follow-up rows';
 end if;
end $$;
select public.duk_record_customer_collection_followup(
 '22222222-2222-4222-8222-222222222222',(select id from public.duk_sales where business_id='22222222-2222-4222-8222-222222222222' and invoice_number='B35-ISOLATED-001'),
 current_date+7,30,'Customer agreed to pay next week','batch35-followup-key-001',true
) ->> 'followup_id' as followup_id \gset
select set_config('test.followup_id', :'followup_id', false);
do $$
begin
 if not exists(select 1 from public.duk_customer_collection_followups
  where id=current_setting('test.followup_id')::uuid and sale_id=(select id from public.duk_sales where business_id='22222222-2222-4222-8222-222222222222' and invoice_number='B35-ISOLATED-001')
   and promised_amount=30 and note='Customer agreed to pay next week'
   and actor_user_id='11111111-1111-4111-8111-111111111111') then
  raise exception 'owner-confirmed collection follow-up was not recorded correctly';
 end if;
end $$;
do $$
declare v jsonb;
begin
 v:=public.duk_record_customer_collection_followup(
  '22222222-2222-4222-8222-222222222222',(select id from public.duk_sales where business_id='22222222-2222-4222-8222-222222222222' and invoice_number='B35-ISOLATED-001'),
  current_date+7,30,'Customer agreed to pay next week','batch35-followup-key-001',true);
 if v->>'duplicate'<>'true' or v->>'followup_id'<>current_setting('test.followup_id') then
  raise exception 'same-key follow-up retry was not idempotent';
 end if;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
do $$ begin
 if exists(select 1 from public.duk_customer_collection_followups where business_id='22222222-2222-4222-8222-222222222222') then
  raise exception 'foreign tenant can read collection follow-ups';
 end if;
end $$;
reset role;
