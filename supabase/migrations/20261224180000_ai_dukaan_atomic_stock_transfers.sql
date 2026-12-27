-- AI Dukaan Manager atomic multi-location transfers.
-- Branch-only migration. Do not apply to a live database without separate approval.
begin;

create table if not exists public.duk_stock_transfers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  source_location_id uuid not null,
  destination_location_id uuid not null,
  idempotency_key text not null check (length(idempotency_key) between 8 and 128),
  request_hash text not null check (request_hash ~ '^[0-9a-f]{32}$'),
  source_transaction_id uuid not null,
  destination_transaction_id uuid not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (business_id,id),
  unique (business_id,idempotency_key),
  constraint duk_stock_transfers_distinct_locations check (source_location_id <> destination_location_id),
  constraint duk_stock_transfers_source_fk foreign key (business_id,source_location_id)
    references public.duk_inventory_locations(business_id,id),
  constraint duk_stock_transfers_destination_fk foreign key (business_id,destination_location_id)
    references public.duk_inventory_locations(business_id,id),
  constraint duk_stock_transfers_source_tx_fk foreign key (business_id,source_transaction_id)
    references public.duk_stock_transactions(business_id,id) deferrable initially deferred,
  constraint duk_stock_transfers_destination_tx_fk foreign key (business_id,destination_transaction_id)
    references public.duk_stock_transactions(business_id,id) deferrable initially deferred
);

create table if not exists public.duk_stock_transfer_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  transfer_id uuid not null,
  product_id uuid not null,
  quantity numeric(14,3) not null check (quantity > 0),
  unit text not null,
  line_no integer not null check (line_no > 0),
  created_at timestamptz not null default now(),
  unique (business_id,transfer_id,line_no),
  unique (business_id,transfer_id,product_id),
  foreign key (business_id,transfer_id) references public.duk_stock_transfers(business_id,id),
  foreign key (business_id,product_id) references public.duk_products(business_id,id)
);

alter table public.duk_stock_transfers enable row level security;
alter table public.duk_stock_transfer_items enable row level security;

drop policy if exists duk_stock_transfers_owner_select on public.duk_stock_transfers;
create policy duk_stock_transfers_owner_select on public.duk_stock_transfers
for select to authenticated using (exists (
  select 1 from public.businesses b
  where b.id=duk_stock_transfers.business_id and b.owner_user_id=auth.uid()
));
drop policy if exists duk_stock_transfer_items_owner_select on public.duk_stock_transfer_items;
create policy duk_stock_transfer_items_owner_select on public.duk_stock_transfer_items
for select to authenticated using (exists (
  select 1 from public.businesses b
  where b.id=duk_stock_transfer_items.business_id and b.owner_user_id=auth.uid()
));

revoke all on public.duk_stock_transfers, public.duk_stock_transfer_items from anon, authenticated;
grant select on public.duk_stock_transfers, public.duk_stock_transfer_items to authenticated;
grant all on public.duk_stock_transfers, public.duk_stock_transfer_items to service_role;

create or replace function public.duk_post_stock_transfer(
  p_business_id uuid,
  p_source_location_id uuid,
  p_destination_location_id uuid,
  p_idempotency_key text,
  p_lines jsonb,
  p_owner_confirmed boolean default false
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
  v_transfer_id uuid;
  v_source_tx uuid := gen_random_uuid();
  v_destination_tx uuid := gen_random_uuid();
  v_line jsonb;
  v_product_id uuid;
  v_qty numeric(14,3);
  v_source_balance numeric(14,3);
  v_unit text;
  v_line_no integer := 0;
  v_count integer;
  v_distinct_count integer;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;
  if not p_owner_confirmed then
    raise exception 'Owner confirmation is required' using errcode='42501';
  end if;
  if not exists (select 1 from public.businesses b
                 where b.id=p_business_id and b.owner_user_id=v_user_id) then
    raise exception 'Business access denied' using errcode='42501';
  end if;
  if p_source_location_id is null or p_destination_location_id is null
     or p_source_location_id=p_destination_location_id then
    raise exception 'Two distinct inventory locations are required' using errcode='22023';
  end if;
  if p_idempotency_key is null or length(p_idempotency_key) not between 8 and 128 then
    raise exception 'Invalid idempotency key' using errcode='22023';
  end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) not between 1 and 100 then
    raise exception 'Transfer requires 1 to 100 product lines' using errcode='22023';
  end if;
  if (select count(*) from public.duk_inventory_locations l
      where l.business_id=p_business_id and l.is_active
        and l.id in (p_source_location_id,p_destination_location_id)) <> 2 then
    raise exception 'Both locations must belong to this business and be active' using errcode='22023';
  end if;

  select count(*),count(distinct x.product_id)
    into v_count,v_distinct_count
  from jsonb_to_recordset(p_lines) as x(product_id uuid,quantity numeric);
  if v_count <> v_distinct_count then
    raise exception 'Duplicate product lines are not allowed' using errcode='22023';
  end if;
  if exists (select 1 from jsonb_to_recordset(p_lines) as x(product_id uuid,quantity numeric)
             where x.product_id is null or x.quantity is null or x.quantity <= 0
                or x.quantity::text in ('NaN','Infinity','-Infinity')) then
    raise exception 'Each transfer line requires a product and positive finite quantity' using errcode='22023';
  end if;

  v_hash := md5(jsonb_build_object(
    'business_id',p_business_id,'source',p_source_location_id,
    'destination',p_destination_location_id,'lines',p_lines
  )::text);

  insert into public.duk_stock_transfers(
    business_id,source_location_id,destination_location_id,idempotency_key,request_hash,
    source_transaction_id,destination_transaction_id,created_by
  ) values (
    p_business_id,p_source_location_id,p_destination_location_id,p_idempotency_key,v_hash,
    v_source_tx,v_destination_tx,v_user_id
  ) on conflict (business_id,idempotency_key) do nothing
  returning id into v_transfer_id;

  if v_transfer_id is null then
    select id,request_hash into v_transfer_id,v_existing_hash
    from public.duk_stock_transfers
    where business_id=p_business_id and idempotency_key=p_idempotency_key
    for update;
    if v_existing_hash <> v_hash then
      raise exception 'Idempotency key reused with a different transfer payload' using errcode='22023';
    end if;
    return jsonb_build_object('success',true,'duplicate',true,'transfer_id',v_transfer_id);
  end if;

  -- Materialize both balance rows, then lock every product/location pair in one
  -- globally deterministic order. The paired ledger writes below are one SQL transaction.
  insert into public.duk_stock_balances(business_id,product_id,location_id,quantity)
  select p_business_id,x.product_id,l.location_id,0
  from jsonb_to_recordset(p_lines) as x(product_id uuid,quantity numeric)
  cross join (values (p_source_location_id),(p_destination_location_id)) as l(location_id)
  on conflict (business_id,product_id,location_id) do nothing;

  perform sb.id
  from public.duk_stock_balances sb
  join jsonb_to_recordset(p_lines) as x(product_id uuid,quantity numeric)
    on x.product_id=sb.product_id
  where sb.business_id=p_business_id
    and sb.location_id in (p_source_location_id,p_destination_location_id)
  order by sb.product_id,sb.location_id
  for update of sb;

  insert into public.duk_stock_transactions(
    id,business_id,idempotency_key,request_hash,transaction_type,location_id,created_by
  ) values
    (v_source_tx,p_business_id,'transfer-out:'||md5(p_idempotency_key),v_hash,'transfer_out',p_source_location_id,v_user_id),
    (v_destination_tx,p_business_id,'transfer-in:'||md5(p_idempotency_key),v_hash,'transfer_in',p_destination_location_id,v_user_id);

  for v_line in
    select value from jsonb_array_elements(p_lines)
    order by (value->>'product_id')::uuid
  loop
    v_line_no := v_line_no+1;
    v_product_id := (v_line->>'product_id')::uuid;
    v_qty := (v_line->>'quantity')::numeric;
    select p.base_unit into v_unit from public.duk_products p
    where p.business_id=p_business_id and p.id=v_product_id and p.is_active;
    if v_unit is null then
      raise exception 'Product is missing, inactive or belongs to another business' using errcode='22023';
    end if;

    select quantity into v_source_balance from public.duk_stock_balances
    where business_id=p_business_id and product_id=v_product_id
      and location_id=p_source_location_id;
    if v_source_balance < v_qty then
      raise exception 'Insufficient source stock for product %',v_product_id using errcode='23514';
    end if;

    update public.duk_stock_balances set quantity=quantity-v_qty,updated_at=now()
    where business_id=p_business_id and product_id=v_product_id and location_id=p_source_location_id;
    update public.duk_stock_balances set quantity=quantity+v_qty,updated_at=now()
    where business_id=p_business_id and product_id=v_product_id and location_id=p_destination_location_id;

    insert into public.duk_stock_movements(
      business_id,transaction_id,product_id,location_id,line_no,movement_type,quantity_delta,unit
    ) values
      (p_business_id,v_source_tx,v_product_id,p_source_location_id,v_line_no,'transfer_out',-v_qty,v_unit),
      (p_business_id,v_destination_tx,v_product_id,p_destination_location_id,v_line_no,'transfer_in',v_qty,v_unit);

    insert into public.duk_stock_transfer_items(business_id,transfer_id,product_id,quantity,unit,line_no)
    values (p_business_id,v_transfer_id,v_product_id,v_qty,v_unit,v_line_no);
  end loop;

  return jsonb_build_object('success',true,'duplicate',false,'transfer_id',v_transfer_id,
    'source_transaction_id',v_source_tx,'destination_transaction_id',v_destination_tx);
end;
$function$;

revoke all on function public.duk_post_stock_transfer(uuid,uuid,uuid,text,jsonb,boolean) from public,anon;
grant execute on function public.duk_post_stock_transfer(uuid,uuid,uuid,text,jsonb,boolean) to authenticated,service_role;

commit;
