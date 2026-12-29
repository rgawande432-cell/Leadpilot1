-- Require explicit owner confirmation at the database boundary for expiry-lot registration.
-- Branch-only migration; apply only to disposable CI PostgreSQL until separately reviewed.
begin;

drop function if exists public.duk_register_expiry_lot(uuid,uuid,uuid,text,numeric,date,text);

-- Expiry lots are receipt records. Owners may read them, but may not directly
-- insert, edit, or delete them through the Data API. FEFO consumption continues
-- through its SECURITY DEFINER trigger.
drop policy if exists duk_expiry_lots_owner_insert on public.duk_expiry_lots;
drop policy if exists duk_expiry_lots_owner_update on public.duk_expiry_lots;
revoke insert, update, delete on public.duk_expiry_lots from public, anon, authenticated;
grant select on public.duk_expiry_lots to authenticated;

create or replace function public.duk_register_expiry_lot(
  p_business_id uuid,
  p_product_id uuid,
  p_location_id uuid,
  p_lot_code text,
  p_received_quantity numeric,
  p_expires_on date,
  p_notes text default '',
  p_owner_confirmed boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $function$
declare
  v_user_id uuid := auth.uid();
  v_lot_id uuid;
  v_existing public.duk_expiry_lots%rowtype;
  v_lot_code text := nullif(trim(p_lot_code), '');
  v_notes text := coalesce(p_notes, '');
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_owner_confirmed is distinct from true then
    raise exception 'Explicit owner confirmation is required' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.businesses b
    where b.id = p_business_id and b.owner_user_id = v_user_id
  ) then
    raise exception 'Business access denied' using errcode = '42501';
  end if;

  if p_business_id is null or p_product_id is null or p_location_id is null
     or v_lot_code is null or length(v_lot_code) > 120
     or p_received_quantity is null or p_received_quantity <= 0
     or p_received_quantity >= 100000000000
     or p_expires_on is null or length(v_notes) > 1000 then
    raise exception 'Invalid expiry lot details' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.duk_products p
    where p.business_id = p_business_id and p.id = p_product_id and p.is_active
  ) then
    raise exception 'Active product not found for this business' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.duk_inventory_locations l
    where l.business_id = p_business_id and l.id = p_location_id and l.is_active
  ) then
    raise exception 'Active inventory location not found for this business' using errcode = '22023';
  end if;

  insert into public.duk_expiry_lots(
    business_id, product_id, location_id, lot_code,
    received_quantity, remaining_quantity, expires_on, notes, created_by
  ) values (
    p_business_id, p_product_id, p_location_id, v_lot_code,
    p_received_quantity, p_received_quantity, p_expires_on, v_notes, v_user_id
  )
  on conflict (business_id, location_id, product_id, lot_code) do nothing
  returning id into v_lot_id;

  if v_lot_id is not null then
    return jsonb_build_object('success', true, 'duplicate', false, 'lot_id', v_lot_id);
  end if;

  select * into v_existing
  from public.duk_expiry_lots x
  where x.business_id = p_business_id
    and x.location_id = p_location_id
    and x.product_id = p_product_id
    and x.lot_code = v_lot_code
  for update;

  if v_existing.received_quantity is distinct from p_received_quantity
     or v_existing.expires_on is distinct from p_expires_on
     or v_existing.notes is distinct from v_notes then
    raise exception 'Lot code already exists with different receipt details' using errcode = '22023';
  end if;

  return jsonb_build_object('success', true, 'duplicate', true, 'lot_id', v_existing.id);
end;
$function$;

revoke all on function public.duk_register_expiry_lot(uuid,uuid,uuid,text,numeric,date,text,boolean)
  from public, anon;
grant execute on function public.duk_register_expiry_lot(uuid,uuid,uuid,text,numeric,date,text,boolean)
  to authenticated;

commit;
