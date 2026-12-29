-- Database-backed idempotency and tenant authorization for creation RPCs.
-- Runs only against disposable CI PostgreSQL after the creation-idempotency migration.
\set ON_ERROR_STOP on
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);

do $creation_idempotency$
declare
  v1 jsonb;
  v2 jsonb;
  v_count integer;
  v_key constant uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
begin
  v1:=public.duk_create_inventory_location(
    '22222222-2222-4222-8222-222222222222',
    '{"name":"Idempotent location fixture","location_type":"warehouse"}'::jsonb,
    v_key,true
  );
  v2:=public.duk_create_inventory_location(
    '22222222-2222-4222-8222-222222222222',
    '{"name":"Idempotent location fixture","location_type":"warehouse"}'::jsonb,
    v_key,true
  );
  if v1->>'id' is distinct from v2->>'id' or v2->>'duplicate'<>'true' then
    raise exception 'Location retry did not return the original row';
  end if;
  select count(*) into v_count from public.duk_inventory_locations
   where business_id='22222222-2222-4222-8222-222222222222'
     and name='Idempotent location fixture';
  if v_count<>1 then raise exception 'Location retry created % rows',v_count; end if;

  begin
    perform public.duk_create_inventory_location(
      '22222222-2222-4222-8222-222222222222',
      '{"name":"Different location payload","location_type":"warehouse"}'::jsonb,
      v_key,true
    );
    raise exception 'Location idempotency key accepted a changed payload';
  exception when sqlstate '22023' then null;
  end;

  v1:=public.duk_create_customer(
    '22222222-2222-4222-8222-222222222222',
    '{"display_name":"Idempotent customer fixture","phone":"9000000001","email":"idempotent@example.test"}'::jsonb,
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',true
  );
  v2:=public.duk_create_customer(
    '22222222-2222-4222-8222-222222222222',
    '{"display_name":"Idempotent customer fixture","phone":"9000000001","email":"idempotent@example.test"}'::jsonb,
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',true
  );
  if v1->>'id' is distinct from v2->>'id' or v2->>'duplicate'<>'true' then
    raise exception 'Customer retry did not return the original row';
  end if;
  select count(*) into v_count from public.duk_customers
   where business_id='22222222-2222-4222-8222-222222222222'
     and display_name='Idempotent customer fixture';
  if v_count<>1 then raise exception 'Customer retry created % rows',v_count; end if;

  v1:=public.duk_import_catalogue(
    '22222222-2222-4222-8222-222222222222',
    '[{"name":"Idempotent product fixture","sku":"CI-IDEMPOTENT-001","base_unit":"piece","selling_price":10,"cost_price":5,"reorder_level":2}]'::jsonb,
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',true
  );
  v2:=public.duk_import_catalogue(
    '22222222-2222-4222-8222-222222222222',
    '[{"name":"Idempotent product fixture","sku":"CI-IDEMPOTENT-001","base_unit":"piece","selling_price":10,"cost_price":5,"reorder_level":2}]'::jsonb,
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',true
  );
  if v1->'products'->0->>'id' is distinct from v2->'products'->0->>'id'
     or v2->>'duplicate'<>'true' then
    raise exception 'Catalogue retry did not return original product ids';
  end if;
  select count(*) into v_count from public.duk_products
   where business_id='22222222-2222-4222-8222-222222222222'
     and sku='CI-IDEMPOTENT-001';
  if v_count<>1 then raise exception 'Catalogue retry created % products',v_count; end if;

  begin
    perform public.duk_create_customer(
      '22222222-2222-4222-8222-222222222222',
      '{"display_name":"No confirmation","phone":"","email":""}'::jsonb,
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4',false
    );
    raise exception 'Customer creation did not require owner confirmation';
  exception when sqlstate '42501' then null;
  end;
end;
$creation_idempotency$;

-- Owner B cannot call a creation RPC against Owner A's business.
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
do $creation_tenant_isolation$
begin
  begin
    perform public.duk_create_customer(
      '22222222-2222-4222-8222-222222222222',
      '{"display_name":"Foreign tenant","phone":"","email":""}'::jsonb,
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',true
    );
    raise exception 'Owner B created a customer for Owner A';
  exception when sqlstate '42501' then null;
  end;
end;
$creation_tenant_isolation$;

reset role;
do $creation_acl$
begin
  if has_function_privilege('anon','public.duk_create_inventory_location(uuid,jsonb,uuid,boolean)','EXECUTE')
     or has_function_privilege('anon','public.duk_create_customer(uuid,jsonb,uuid,boolean)','EXECUTE')
     or has_function_privilege('anon','public.duk_import_catalogue(uuid,jsonb,uuid,boolean)','EXECUTE') then
    raise exception 'anon unexpectedly has creation RPC execute privilege';
  end if;
  if has_table_privilege('authenticated','public.duk_creation_idempotency','SELECT')
     or has_table_privilege('authenticated','public.duk_creation_idempotency','INSERT') then
    raise exception 'authenticated unexpectedly has direct access to idempotency receipts';
  end if;
end;
$creation_acl$;


do $creation_sha256$
begin
  if exists (
    select 1 from public.duk_creation_idempotency
    where (operation_type='location_create' and idempotency_key='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'
       and payload_hash <> encode(extensions.digest('{"name":"Idempotent location fixture","location_type":"warehouse"}'::jsonb::text,'sha256'),'hex'))
       or (operation_type='customer_create' and idempotency_key='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2'
       and payload_hash <> encode(extensions.digest('{"display_name":"Idempotent customer fixture","phone":"9000000001","email":"idempotent@example.test"}'::jsonb::text,'sha256'),'hex'))
       or (operation_type='catalogue_import' and idempotency_key='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3'
       and payload_hash <> encode(extensions.digest('[{"name":"Idempotent product fixture","sku":"CI-IDEMPOTENT-001","base_unit":"piece","selling_price":10,"cost_price":5,"reorder_level":2}]'::jsonb::text,'sha256'),'hex'))
  ) then raise exception 'Creation idempotency receipt is not the expected SHA-256 digest'; end if;
  if exists(select 1 from public.duk_creation_idempotency where length(payload_hash)<>64) then
    raise exception 'Creation idempotency receipt is not a 64-character SHA-256 digest';
  end if;
end;
$creation_sha256$;

