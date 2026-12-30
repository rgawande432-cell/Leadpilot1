-- Real AI Dukaan application authorization tests (disposable PostgreSQL 17 only).
-- This deliberately targets the application membership table, RLS and posting RPCs.
\set ON_ERROR_STOP on
begin;
do $$
begin
 if to_regclass('public.duk_staff_memberships') is null
   or to_regprocedure('public.duk_business_has_permission(uuid,text)') is null
   or to_regprocedure('public.duk_manage_staff_membership(uuid,uuid,text,boolean)') is null then
  raise exception 'Application staff authorization schema/RPC is missing';
 end if;
end $$;
insert into auth.users(id) values
 ('55555555-5555-4555-8555-555555555555'),
 ('66666666-6666-4666-8666-666666666666'),
 ('77777777-7777-4777-8777-777777777777'),
 ('88888888-8888-4888-8888-888888888888')
on conflict do nothing;
insert into public.duk_inventory_locations(business_id,name)
values('22222222-2222-4222-8222-222222222222','Staff Auth Test Location')
on conflict do nothing;
insert into public.duk_products(business_id,name)
values('22222222-2222-4222-8222-222222222222','Staff Auth Test Product')
on conflict do nothing;
insert into public.duk_suppliers(business_id,name)
values('22222222-2222-4222-8222-222222222222','Staff Authorization Supplier')
on conflict do nothing;
insert into public.duk_supplier_products(business_id,supplier_id,product_id,last_cost)
select '22222222-2222-4222-8222-222222222222',s.id,p.id,10
from public.duk_suppliers s cross join public.duk_products p
where s.business_id='22222222-2222-4222-8222-222222222222'
  and s.name='Staff Authorization Supplier'
  and p.business_id='22222222-2222-4222-8222-222222222222'
on conflict(business_id,supplier_id,product_id) do nothing;

-- Owner provisions the actual memberships through the owner-only application RPC.
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select set_config('request.jwt.claim.role','authenticated',true);
select public.duk_manage_staff_membership('22222222-2222-4222-8222-222222222222','55555555-5555-4555-8555-555555555555','manager',true);
select public.duk_manage_staff_membership('22222222-2222-4222-8222-222222222222','66666666-6666-4666-8666-666666666666','operator',true);
select public.duk_manage_staff_membership('22222222-2222-4222-8222-222222222222','77777777-7777-4777-8777-777777777777','viewer',true);
select public.duk_manage_staff_membership('22222222-2222-4222-8222-222222222222','88888888-8888-4888-8888-888888888888','manager',true);
do $$
begin
 if (select count(*) from public.duk_staff_membership_events where business_id='22222222-2222-4222-8222-222222222222')<>4
 then raise exception 'Owner membership changes were not fully audited'; end if;
 if not exists(select 1 from public.duk_staff_membership_events where user_id='55555555-5555-4555-8555-555555555555' and event_type='created' and actor_user_id='11111111-1111-4111-8111-111111111111')
 then raise exception 'Staff membership audit actor or event type is missing'; end if;
end $$;
reset role;

-- Manager: inventory/sales/purchasing R/W and collections R; sensitive operations denied.
set local role authenticated;
select set_config('request.jwt.claim.sub','55555555-5555-4555-8555-555555555555',true);
select set_config('request.jwt.claim.role','authenticated',true);
do $$
begin
 if not public.duk_business_has_permission('22222222-2222-4222-8222-222222222222','inventory_write')
 or not public.duk_business_has_permission('22222222-2222-4222-8222-222222222222','sales_write')
 or not public.duk_business_has_permission('22222222-2222-4222-8222-222222222222','purchasing_write')
 or not public.duk_business_has_permission('22222222-2222-4222-8222-222222222222','collections_read')
 or public.duk_business_has_permission('22222222-2222-4222-8222-222222222222','payment_write')
 or public.duk_business_has_permission('22222222-2222-4222-8222-222222222222','refund_write')
 or public.duk_business_has_permission('22222222-2222-4222-8222-222222222222','collection_promise_write')
 or public.duk_business_has_permission('22222222-2222-4222-8222-222222222222','membership_admin')
 then raise exception 'Manager permission matrix mismatch'; end if;
 if not exists(select 1 from public.duk_products where business_id='22222222-2222-4222-8222-222222222222')
 then raise exception 'Manager cannot read application inventory via RLS'; end if;
 if exists(select 1 from public.duk_staff_membership_events where business_id='22222222-2222-4222-8222-222222222222')
 then raise exception 'Manager can read owner-only membership audit events'; end if;
end $$;
reset role;

-- Exercise the actual stock-count RPC for an authorized Manager; money and promises stay owner-only.
set local role authenticated;
select set_config('request.jwt.claim.sub','55555555-5555-4555-8555-555555555555',true);
select set_config('request.jwt.claim.role','authenticated',true);
do $$
declare v_product uuid; v_location uuid; v_expected numeric(14,3); v_supplier uuid; v_po jsonb;
begin
 select id into v_product from public.duk_products where business_id='22222222-2222-4222-8222-222222222222' order by id limit 1;
 select id into v_location from public.duk_inventory_locations where business_id='22222222-2222-4222-8222-222222222222' order by id limit 1;
 select id into v_supplier from public.duk_suppliers where business_id='22222222-2222-4222-8222-222222222222' and name='Staff Authorization Supplier';
 select coalesce((select quantity from public.duk_stock_balances where business_id='22222222-2222-4222-8222-222222222222' and product_id=v_product and location_id=v_location),0) into v_expected;
 perform public.duk_post_stock_count('22222222-2222-4222-8222-222222222222'::uuid,v_location,v_product,v_expected,v_expected,'staff-manager-count-01'::text,true);
 v_po:=public.duk_create_purchase_order(
  '22222222-2222-4222-8222-222222222222'::uuid,v_supplier,v_location,'staff-manager-po-0001',
  jsonb_build_array(jsonb_build_object('product_id',v_product,'quantity',2,'unit_cost',10)),
  current_date+7,'manager authorized purchase order',true);
 if coalesce((v_po->>'success')::boolean,false) is not true then
  raise exception 'Manager purchase-order RPC did not succeed'; end if;
 begin
  perform public.duk_record_sale_payment('22222222-2222-4222-8222-222222222222',null,null,'cash','','',true);
  raise exception 'Manager unexpectedly recorded a payment';
 exception when insufficient_privilege then null;
 end;
 begin
  perform public.duk_record_customer_collection_followup('22222222-2222-4222-8222-222222222222',null,current_date+1,1,'','staff-manager-followup-01',true);
  raise exception 'Manager unexpectedly recorded a collection promise';
 exception when insufficient_privilege then null;
 end;
end $$;

-- Operator: inventory/sales R/W only; no purchasing or collections.
set local role authenticated;
select set_config('request.jwt.claim.sub','66666666-6666-4666-8666-666666666666',true);
select set_config('request.jwt.claim.role','authenticated',true);
do $$
begin
 if not public.duk_business_has_permission('22222222-2222-4222-8222-222222222222','inventory_write')
 or not public.duk_business_has_permission('22222222-2222-4222-8222-222222222222','sales_write')
 or public.duk_business_has_permission('22222222-2222-4222-8222-222222222222','purchasing_read')
 or public.duk_business_has_permission('22222222-2222-4222-8222-222222222222','collections_read')
 then raise exception 'Operator permission matrix mismatch'; end if;
 if not exists(select 1 from public.duk_products where business_id='22222222-2222-4222-8222-222222222222')
 then raise exception 'Operator cannot read application inventory via RLS'; end if;
end $$;
reset role;

-- Exercise the actual stock-count RPC for an authorized Operator.
set local role authenticated;
select set_config('request.jwt.claim.sub','66666666-6666-4666-8666-666666666666',true);
select set_config('request.jwt.claim.role','authenticated',true);
do $$
declare v_product uuid; v_location uuid; v_expected numeric(14,3); v_supplier uuid;
begin
 select id into v_product from public.duk_products where business_id='22222222-2222-4222-8222-222222222222' order by id limit 1;
 select id into v_location from public.duk_inventory_locations where business_id='22222222-2222-4222-8222-222222222222' order by id limit 1;
 select id into v_supplier from public.duk_suppliers where business_id='22222222-2222-4222-8222-222222222222' and name='Staff Authorization Supplier';
 select coalesce((select quantity from public.duk_stock_balances where business_id='22222222-2222-4222-8222-222222222222' and product_id=v_product and location_id=v_location),0) into v_expected;
 perform public.duk_post_stock_count('22222222-2222-4222-8222-222222222222'::uuid,v_location,v_product,v_expected,v_expected,'staff-operator-count-01'::text,true);
 begin
  perform public.duk_create_purchase_order(
   '22222222-2222-4222-8222-222222222222'::uuid,v_supplier,v_location,'staff-operator-po-0001',
   jsonb_build_array(jsonb_build_object('product_id',v_product,'quantity',2,'unit_cost',10)),
   current_date+7,'operator must not create purchasing',true);
  raise exception 'Operator unexpectedly created a purchase order';
 exception when insufficient_privilege then null;
 end;
end $$;

-- Viewer: inventory/sales/collections read-only.
set local role authenticated;
select set_config('request.jwt.claim.sub','77777777-7777-4777-8777-777777777777',true);
select set_config('request.jwt.claim.role','authenticated',true);
do $$
begin
 if not public.duk_business_has_permission('22222222-2222-4222-8222-222222222222','inventory_read')
 or not public.duk_business_has_permission('22222222-2222-4222-8222-222222222222','sales_read')
 or not public.duk_business_has_permission('22222222-2222-4222-8222-222222222222','collections_read')
 or public.duk_business_has_permission('22222222-2222-4222-8222-222222222222','inventory_write')
 or public.duk_business_has_permission('22222222-2222-4222-8222-222222222222','sales_write')
 or public.duk_business_has_permission('22222222-2222-4222-8222-222222222222','purchasing_read')
 then raise exception 'Viewer permission matrix mismatch'; end if;
end $$;
do $$
declare v_product uuid; v_location uuid;
begin
 select id into v_product from public.duk_products where business_id='22222222-2222-4222-8222-222222222222' order by id limit 1;
 select id into v_location from public.duk_inventory_locations where business_id='22222222-2222-4222-8222-222222222222' order by id limit 1;
 begin
  perform public.duk_post_stock_count('22222222-2222-4222-8222-222222222222'::uuid,v_location,v_product,0,0,'staff-viewer-count-01'::text,true);
  raise exception 'Viewer unexpectedly posted a stock count';
 exception when insufficient_privilege then null;
 end;
end $$;
reset role;

-- Revoked membership: immediate denial on next statement, no stale JWT role claim.
set local role authenticated;
select set_config('request.jwt.claim.sub','88888888-8888-4888-8888-888888888888',true);
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select public.duk_manage_staff_membership('22222222-2222-4222-8222-222222222222','88888888-8888-4888-8888-888888888888','manager',false);
select set_config('request.jwt.claim.sub','88888888-8888-4888-8888-888888888888',true);
do $$
begin
 if public.duk_business_has_permission('22222222-2222-4222-8222-222222222222','inventory_read')
 then raise exception 'Revoked member retained access'; end if;
end $$;
reset role;

-- Foreign tenant and anonymous cannot read or write another business.
set local role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
select set_config('request.jwt.claim.role','authenticated',true);
do $$
begin
 if public.duk_business_has_permission('22222222-2222-4222-8222-222222222222','inventory_read')
 then raise exception 'Foreign tenant access granted'; end if;
end $$;
reset role;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
select set_config('request.jwt.claim.role','anon',true);
do $$
begin
 if has_function_privilege('anon',to_regprocedure('public.duk_business_has_permission(uuid,text)'),'EXECUTE')
 then raise exception 'Anonymous can execute the SECURITY DEFINER permission helper'; end if;
 if has_function_privilege('anon',to_regprocedure('public.duk_manage_staff_membership(uuid,uuid,text,boolean)'),'EXECUTE')
 then raise exception 'Anonymous can execute staff administration'; end if;
end $$;
reset role;

-- Trusted service role is a server principal only; its JWT role must be explicit.
set local role service_role;
select set_config('request.jwt.claim.sub','',true);
select set_config('request.jwt.claim.role','service_role',true);
do $$
begin
 if not public.duk_business_has_permission('22222222-2222-4222-8222-222222222222','inventory_write')
 then raise exception 'Server service role lost its trusted backend permission'; end if;
end $$;
reset role;
rollback;
