-- Database-enforced, tenant-scoped idempotency for browser-originated catalogue,
-- location and customer creation. Receipts and entity writes commit atomically.
begin;

create table if not exists public.duk_creation_idempotency (
  business_id uuid not null references public.businesses(id) on delete cascade,
  operation_type text not null check (operation_type in ('catalogue_import','location_create','customer_create')),
  idempotency_key uuid not null,
  payload_hash text not null check (length(payload_hash)=64),
  response jsonb,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  primary key (business_id, operation_type, idempotency_key)
);
alter table public.duk_creation_idempotency enable row level security;
revoke all on public.duk_creation_idempotency from public, anon, authenticated;
grant all on public.duk_creation_idempotency to service_role;

create or replace function public.duk_create_inventory_location(
  p_business_id uuid, p_location jsonb, p_idempotency_key uuid, p_owner_confirmed boolean
) returns jsonb
language plpgsql security definer
set search_path = ''
as $function$
declare
  v_user uuid := auth.uid();
  v_hash text := encode(extensions.digest(p_location::text, 'sha256'), 'hex');
  v_rows integer;
  v_response jsonb;
  v_location_id uuid;
begin
  if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_owner_confirmed is distinct from true then raise exception 'Explicit owner confirmation is required' using errcode='42501'; end if;
  if p_idempotency_key is null or jsonb_typeof(p_location) is distinct from 'object' or nullif(trim(p_location->>'name'),'') is null then
    raise exception 'A valid idempotency key and location payload are required' using errcode='22023';
  end if;
  if not exists(select 1 from public.businesses b where b.id=p_business_id and b.owner_user_id=v_user) then
    raise exception 'Business access denied' using errcode='42501';
  end if;

  insert into public.duk_creation_idempotency(business_id,operation_type,idempotency_key,payload_hash,created_by)
  values(p_business_id,'location_create',p_idempotency_key,v_hash,v_user)
  on conflict do nothing;
  get diagnostics v_rows = row_count;
  if v_rows=0 then
    select r.payload_hash,r.response into v_hash,v_response
    from public.duk_creation_idempotency r
    where r.business_id=p_business_id and r.operation_type='location_create' and r.idempotency_key=p_idempotency_key;
    if v_hash <> encode(extensions.digest(p_location::text, 'sha256'), 'hex') then raise exception 'Idempotency key was already used with a different payload' using errcode='22023'; end if;
    if v_response is null then raise exception 'Creation request is still being finalized; retry with the same key' using errcode='40001'; end if;
    return v_response || jsonb_build_object('duplicate',true);
  end if;

  insert into public.duk_inventory_locations(business_id,name,location_type)
  values(p_business_id,trim(p_location->>'name'),coalesce(nullif(p_location->>'location_type',''),'shop'))
  returning id into v_location_id;
  v_response:=jsonb_build_object('id',v_location_id,'name',trim(p_location->>'name'));
  update public.duk_creation_idempotency set response=v_response
  where business_id=p_business_id and operation_type='location_create' and idempotency_key=p_idempotency_key;
  return v_response || jsonb_build_object('duplicate',false);
end;
$function$;

create or replace function public.duk_create_customer(
  p_business_id uuid, p_customer jsonb, p_idempotency_key uuid, p_owner_confirmed boolean
) returns jsonb
language plpgsql security definer
set search_path = ''
as $function$
declare
  v_user uuid := auth.uid();
  v_hash text := encode(extensions.digest(p_customer::text, 'sha256'), 'hex');
  v_rows integer;
  v_response jsonb;
  v_customer_id uuid;
begin
  if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_owner_confirmed is distinct from true then raise exception 'Explicit owner confirmation is required' using errcode='42501'; end if;
  if p_idempotency_key is null or jsonb_typeof(p_customer) is distinct from 'object' or nullif(trim(p_customer->>'display_name'),'') is null then
    raise exception 'A valid idempotency key and customer payload are required' using errcode='22023';
  end if;
  if not exists(select 1 from public.businesses b where b.id=p_business_id and b.owner_user_id=v_user) then
    raise exception 'Business access denied' using errcode='42501';
  end if;

  insert into public.duk_creation_idempotency(business_id,operation_type,idempotency_key,payload_hash,created_by)
  values(p_business_id,'customer_create',p_idempotency_key,v_hash,v_user)
  on conflict do nothing;
  get diagnostics v_rows = row_count;
  if v_rows=0 then
    select r.payload_hash,r.response into v_hash,v_response
    from public.duk_creation_idempotency r
    where r.business_id=p_business_id and r.operation_type='customer_create' and r.idempotency_key=p_idempotency_key;
    if v_hash <> encode(extensions.digest(p_customer::text, 'sha256'), 'hex') then raise exception 'Idempotency key was already used with a different payload' using errcode='22023'; end if;
    if v_response is null then raise exception 'Creation request is still being finalized; retry with the same key' using errcode='40001'; end if;
    return v_response || jsonb_build_object('duplicate',true);
  end if;

  insert into public.duk_customers(business_id,display_name,phone,email,created_by)
  values(p_business_id,trim(p_customer->>'display_name'),coalesce(p_customer->>'phone',''),
    coalesce(p_customer->>'email',''),v_user)
  returning id into v_customer_id;
  v_response:=jsonb_build_object('id',v_customer_id,'display_name',trim(p_customer->>'display_name'));
  update public.duk_creation_idempotency set response=v_response
  where business_id=p_business_id and operation_type='customer_create' and idempotency_key=p_idempotency_key;
  return v_response || jsonb_build_object('duplicate',false);
end;
$function$;

create or replace function public.duk_import_catalogue(
  p_business_id uuid, p_products jsonb, p_idempotency_key uuid, p_owner_confirmed boolean
) returns jsonb
language plpgsql security definer
set search_path = ''
as $function$
declare
  v_user uuid := auth.uid();
  v_hash text := encode(extensions.digest(p_products::text, 'sha256'), 'hex');
  v_rows integer;
  v_response jsonb;
begin
  if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_owner_confirmed is distinct from true then raise exception 'Explicit owner confirmation is required' using errcode='42501'; end if;
  if p_idempotency_key is null or jsonb_typeof(p_products) is distinct from 'array' or jsonb_array_length(p_products) not between 1 and 500 then
    raise exception 'A valid idempotency key and 1–500 catalogue rows are required' using errcode='22023';
  end if;
  if not exists(select 1 from public.businesses b where b.id=p_business_id and b.owner_user_id=v_user) then
    raise exception 'Business access denied' using errcode='42501';
  end if;

  insert into public.duk_creation_idempotency(business_id,operation_type,idempotency_key,payload_hash,created_by)
  values(p_business_id,'catalogue_import',p_idempotency_key,v_hash,v_user)
  on conflict do nothing;
  get diagnostics v_rows = row_count;
  if v_rows=0 then
    select r.payload_hash,r.response into v_hash,v_response
    from public.duk_creation_idempotency r
    where r.business_id=p_business_id and r.operation_type='catalogue_import' and r.idempotency_key=p_idempotency_key;
    if v_hash <> encode(extensions.digest(p_products::text, 'sha256'), 'hex') then raise exception 'Idempotency key was already used with a different payload' using errcode='22023'; end if;
    if v_response is null then raise exception 'Creation request is still being finalized; retry with the same key' using errcode='40001'; end if;
    return jsonb_build_object('products',v_response,'duplicate',true);
  end if;

  with input_rows as (
    select x.category_id,x.name,x.sku,x.description,x.base_unit,x.selling_price,x.cost_price,x.reorder_level
    from jsonb_to_recordset(p_products) as x(
      category_id uuid,name text,sku text,description text,base_unit text,
      selling_price numeric,cost_price numeric,reorder_level numeric
    )
  ), inserted as (
    insert into public.duk_products(business_id,category_id,name,sku,description,base_unit,selling_price,cost_price,reorder_level)
    select p_business_id,category_id,trim(name),nullif(trim(sku),''),coalesce(description,''),coalesce(nullif(trim(base_unit),''),'piece'),
      coalesce(selling_price,0),coalesce(cost_price,0),coalesce(reorder_level,0)
    from input_rows
    returning id,sku
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'sku',sku) order by sku),'[]'::jsonb)
  into v_response from inserted;

  update public.duk_creation_idempotency set response=v_response
  where business_id=p_business_id and operation_type='catalogue_import' and idempotency_key=p_idempotency_key;
  return jsonb_build_object('products',v_response,'duplicate',false);
end;
$function$;

revoke all on function public.duk_create_inventory_location(uuid,jsonb,uuid,boolean) from public,anon;
revoke all on function public.duk_create_customer(uuid,jsonb,uuid,boolean) from public,anon;
revoke all on function public.duk_import_catalogue(uuid,jsonb,uuid,boolean) from public,anon;
grant execute on function public.duk_create_inventory_location(uuid,jsonb,uuid,boolean) to authenticated;
grant execute on function public.duk_create_customer(uuid,jsonb,uuid,boolean) to authenticated;
grant execute on function public.duk_import_catalogue(uuid,jsonb,uuid,boolean) to authenticated;

commit;
