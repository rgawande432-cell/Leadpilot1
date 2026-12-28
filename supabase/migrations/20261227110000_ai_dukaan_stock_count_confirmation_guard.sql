-- AI Dukaan Manager Batch 16: compare-and-post physical counts atomically.
-- Branch-only migration. CI applies this only to disposable PostgreSQL.
begin;

create table if not exists public.duk_stock_count_operations (
  business_id uuid not null references public.businesses(id) on delete cascade,
  idempotency_key text not null,
  request_hash text not null,
  transaction_id uuid,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  primary key (business_id, idempotency_key),
  constraint duk_stock_count_operation_transaction_fk
    foreign key (business_id, transaction_id)
    references public.duk_stock_transactions(business_id, id)
);

alter table public.duk_stock_count_operations enable row level security;
drop policy if exists duk_stock_count_operations_owner_select on public.duk_stock_count_operations;
create policy duk_stock_count_operations_owner_select
  on public.duk_stock_count_operations for select to authenticated
  using (exists (
    select 1 from public.businesses b
    where b.id = duk_stock_count_operations.business_id
      and b.owner_user_id = (select auth.uid())
  ));
revoke all on public.duk_stock_count_operations from public, anon, authenticated;
grant select on public.duk_stock_count_operations to authenticated;

create or replace function public.duk_post_stock_count(
  p_business_id uuid,
  p_location_id uuid,
  p_product_id uuid,
  p_expected_quantity numeric,
  p_counted_quantity numeric,
  p_idempotency_key text,
  p_owner_confirmed boolean
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $function$
declare
  v_user_id uuid := auth.uid();
  v_hash text;
  v_existing_hash text;
  v_existing_transaction uuid;
  v_operation_key text := nullif(trim(p_idempotency_key), '');
  v_current numeric(14,3);
  v_delta numeric(14,3);
  v_transaction jsonb;
  v_transaction_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_business_id is null or not exists (
    select 1 from public.businesses b
    where b.id = p_business_id and b.owner_user_id = v_user_id
  ) then
    raise exception 'Business access denied' using errcode = '42501';
  end if;
  if p_owner_confirmed is distinct from true then
    raise exception 'Owner confirmation is required for a physical stock count'
      using errcode = '42501';
  end if;
  if p_location_id is null or p_product_id is null
     or p_expected_quantity is null or p_counted_quantity is null
     or p_expected_quantity < 0 or p_counted_quantity < 0
     or p_expected_quantity >= 100000000000 or p_counted_quantity >= 100000000000
     or p_expected_quantity <> round(p_expected_quantity, 3)
     or p_counted_quantity <> round(p_counted_quantity, 3)
     or v_operation_key is null or length(v_operation_key) not between 8 and 120 then
    raise exception 'Invalid physical stock count details' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.duk_products p
    where p.business_id = p_business_id and p.id = p_product_id and p.is_active
  ) or not exists (
    select 1 from public.duk_inventory_locations l
    where l.business_id = p_business_id and l.id = p_location_id and l.is_active
  ) then
    raise exception 'Active product or inventory location not found for this business' using errcode = '22023';
  end if;

  v_hash := md5(jsonb_build_object(
    'business_id',p_business_id,'location_id',p_location_id,'product_id',p_product_id,
    'expected_quantity',p_expected_quantity,'counted_quantity',p_counted_quantity
  )::text);

  insert into public.duk_stock_count_operations(
    business_id,idempotency_key,request_hash,created_by
  ) values (p_business_id,v_operation_key,v_hash,v_user_id)
  on conflict (business_id,idempotency_key) do nothing;

  if not found then
    select request_hash,transaction_id into v_existing_hash,v_existing_transaction
    from public.duk_stock_count_operations
    where business_id=p_business_id and idempotency_key=v_operation_key
    for update;
    if v_existing_hash is distinct from v_hash then
      raise exception 'Stock count idempotency key was reused with different details' using errcode = '22023';
    end if;
    return jsonb_build_object(
      'success',true,'duplicate',true,'transaction_id',v_existing_transaction
    );
  end if;

  insert into public.duk_stock_balances(business_id,product_id,location_id,quantity)
  values(p_business_id,p_product_id,p_location_id,0)
  on conflict(business_id,product_id,location_id) do nothing;

  select quantity into v_current
  from public.duk_stock_balances
  where business_id=p_business_id and product_id=p_product_id and location_id=p_location_id
  for update;

  if v_current is distinct from p_expected_quantity then
    delete from public.duk_stock_count_operations
    where business_id=p_business_id and idempotency_key=v_operation_key;
    return jsonb_build_object(
      'success',false,'conflict',true,'current_quantity',v_current,
      'message','Stock changed after this count was prepared. Refresh and count again.'
    );
  end if;

  v_delta := p_counted_quantity - v_current;
  if v_delta = 0 then
    return jsonb_build_object(
      'success',true,'duplicate',false,'no_change',true,'current_quantity',v_current
    );
  end if;

  v_transaction := public.duk_post_stock_transaction(
    p_business_id,p_location_id,'COUNT-'||v_operation_key,'manual_adjustment',
    jsonb_build_array(jsonb_build_object('product_id',p_product_id,'quantity_delta',v_delta))
  );
  if not coalesce((v_transaction->>'success')::boolean,false) then
    raise exception 'Physical count adjustment could not be posted';
  end if;
  v_transaction_id := nullif(v_transaction->>'transaction_id','')::uuid;
  update public.duk_stock_count_operations
  set transaction_id=v_transaction_id
  where business_id=p_business_id and idempotency_key=v_operation_key;

  return jsonb_build_object(
    'success',true,'duplicate',false,'no_change',false,
    'transaction_id',v_transaction_id,'current_quantity',p_counted_quantity
  );
end;
$function$;

revoke all on function public.duk_post_stock_count(uuid,uuid,uuid,numeric,numeric,text,boolean)
  from public, anon;
grant execute on function public.duk_post_stock_count(uuid,uuid,uuid,numeric,numeric,text,boolean)
  to authenticated;
revoke all on function public.duk_post_stock_count(uuid,uuid,uuid,numeric,numeric,text)
  from public, anon, authenticated;
drop function public.duk_post_stock_count(uuid,uuid,uuid,numeric,numeric,text);

commit;
