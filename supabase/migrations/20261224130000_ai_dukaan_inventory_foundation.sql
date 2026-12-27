-- AI Dukaan Manager inventory foundation.
-- Branch-only migration draft: do not apply to production without review.
begin;

create table if not exists public.duk_categories (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  normalized_name text generated always as (lower(regexp_replace(trim(name), '\s+', ' ', 'g'))) stored,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, id),
  unique (business_id, normalized_name)
);

create table if not exists public.duk_products (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  category_id uuid,
  name text not null check (length(trim(name)) between 1 and 180),
  sku text,
  description text not null default '',
  base_unit text not null default 'piece' check (length(trim(base_unit)) between 1 and 32),
  selling_price numeric(14,2) not null default 0 check (selling_price >= 0),
  cost_price numeric(14,2) not null default 0 check (cost_price >= 0),
  reorder_level numeric(14,3) not null default 0 check (reorder_level >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, id),
  constraint duk_products_category_business_fk
    foreign key (business_id, category_id)
    references public.duk_categories(business_id, id)
    on delete set null (category_id)
);

create unique index if not exists duk_products_business_sku_uq
  on public.duk_products(business_id, lower(trim(sku)))
  where sku is not null and length(trim(sku)) > 0;
create index if not exists duk_products_business_name_idx
  on public.duk_products(business_id, lower(name));

create table if not exists public.duk_product_barcodes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  product_id uuid not null,
  barcode text not null check (length(trim(barcode)) between 4 and 128),
  barcode_type text not null default 'unknown'
    check (barcode_type in ('ean8','ean13','upc_a','upc_e','code128','qr','unknown')),
  created_at timestamptz not null default now(),
  unique (business_id, barcode),
  constraint duk_product_barcodes_product_business_fk
    foreign key (business_id, product_id)
    references public.duk_products(business_id, id) on delete cascade
);
create index if not exists duk_product_barcodes_product_idx
  on public.duk_product_barcodes(business_id, product_id);

create table if not exists public.duk_inventory_locations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  location_type text not null default 'shop'
    check (location_type in ('shop','warehouse','vehicle','other')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, id)
);
create unique index if not exists duk_inventory_locations_business_name_uq
  on public.duk_inventory_locations(business_id, lower(trim(name)));

create table if not exists public.duk_stock_transactions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  idempotency_key text not null check (length(idempotency_key) between 8 and 128),
  request_hash text not null check (request_hash ~ '^[0-9a-f]{32}$'),
  transaction_type text not null check (transaction_type in (
    'purchase','sale','sale_return','purchase_return','damage','expiry',
    'manual_adjustment','transfer_in','transfer_out'
  )),
  location_id uuid not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (business_id, id),
  unique (business_id, idempotency_key),
  constraint duk_stock_transactions_location_business_fk
    foreign key (business_id, location_id)
    references public.duk_inventory_locations(business_id, id)
);

create table if not exists public.duk_stock_balances (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  product_id uuid not null,
  location_id uuid not null,
  quantity numeric(14,3) not null default 0 check (quantity >= 0),
  updated_at timestamptz not null default now(),
  unique (business_id, product_id, location_id),
  constraint duk_stock_balances_product_business_fk
    foreign key (business_id, product_id)
    references public.duk_products(business_id, id),
  constraint duk_stock_balances_location_business_fk
    foreign key (business_id, location_id)
    references public.duk_inventory_locations(business_id, id)
);

create table if not exists public.duk_stock_movements (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  transaction_id uuid not null,
  product_id uuid not null,
  location_id uuid not null,
  line_no integer not null check (line_no > 0),
  movement_type text not null check (movement_type in (
    'purchase','sale','sale_return','purchase_return','damage','expiry',
    'manual_adjustment','transfer_in','transfer_out'
  )),
  quantity_delta numeric(14,3) not null check (quantity_delta <> 0),
  unit text not null,
  created_at timestamptz not null default now(),
  unique (business_id, transaction_id, line_no),
  constraint duk_stock_movements_transaction_business_fk
    foreign key (business_id, transaction_id)
    references public.duk_stock_transactions(business_id, id),
  constraint duk_stock_movements_product_business_fk
    foreign key (business_id, product_id)
    references public.duk_products(business_id, id),
  constraint duk_stock_movements_location_business_fk
    foreign key (business_id, location_id)
    references public.duk_inventory_locations(business_id, id)
);
create index if not exists duk_stock_movements_product_created_idx
  on public.duk_stock_movements(business_id, product_id, created_at desc);
create index if not exists duk_stock_movements_transaction_idx
  on public.duk_stock_movements(business_id, transaction_id);

create or replace function public.duk_set_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  new.updated_at := now();
  return new;
end;
$function$;

create trigger duk_categories_updated_at
before update on public.duk_categories
for each row execute function public.duk_set_updated_at();
create trigger duk_products_updated_at
before update on public.duk_products
for each row execute function public.duk_set_updated_at();
create trigger duk_inventory_locations_updated_at
before update on public.duk_inventory_locations
for each row execute function public.duk_set_updated_at();

create or replace function public.duk_reject_ledger_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  raise exception 'AI Dukaan Manager ledger records are immutable; post a correcting transaction instead'
    using errcode = '55000';
end;
$function$;

create trigger duk_stock_movements_immutable
before update or delete on public.duk_stock_movements
for each row execute function public.duk_reject_ledger_mutation();
create trigger duk_stock_transactions_immutable
before update or delete on public.duk_stock_transactions
for each row execute function public.duk_reject_ledger_mutation();

create or replace function public.duk_post_stock_transaction(
  p_business_id uuid,
  p_location_id uuid,
  p_idempotency_key text,
  p_transaction_type text,
  p_lines jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_user_id uuid := auth.uid();
  v_request_hash text;
  v_transaction_id uuid;
  v_line jsonb;
  v_product_id uuid;
  v_delta numeric(14,3);
  v_balance numeric(14,3);
  v_line_no integer := 0;
  v_count integer;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.businesses b
    where b.id = p_business_id and b.owner_user_id = v_user_id
  ) then
    raise exception 'Business access denied' using errcode = '42501';
  end if;

  if p_idempotency_key is null or length(p_idempotency_key) not between 8 and 128 then
    raise exception 'Invalid idempotency key' using errcode = '22023';
  end if;
  if p_transaction_type is null or p_transaction_type not in (
    'purchase','sale','sale_return','purchase_return','damage','expiry',
    'manual_adjustment','transfer_in','transfer_out'
  ) then
    raise exception 'Unsupported stock transaction type' using errcode = '22023';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 100 then
    raise exception 'Stock transaction must contain 1 to 100 lines' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.duk_inventory_locations l
    where l.business_id = p_business_id and l.id = p_location_id and l.is_active
  ) then
    raise exception 'Inventory location not found or inactive' using errcode = '22023';
  end if;

  select count(*), count(distinct x.product_id)
    into v_count, v_line_no
  from jsonb_to_recordset(p_lines) as x(product_id uuid, quantity_delta numeric);
  if v_count <> v_line_no then
    raise exception 'Duplicate product lines are not allowed' using errcode = '22023';
  end if;

  v_request_hash := md5(jsonb_build_object(
    'business_id', p_business_id,
    'location_id', p_location_id,
    'transaction_type', p_transaction_type,
    'lines', p_lines
  )::text);

  insert into public.duk_stock_transactions(
    business_id, idempotency_key, request_hash, transaction_type, location_id, created_by
  ) values (
    p_business_id, p_idempotency_key, v_request_hash, p_transaction_type, p_location_id, v_user_id
  )
  on conflict (business_id, idempotency_key) do nothing
  returning id into v_transaction_id;

  if v_transaction_id is null then
    select id, request_hash into v_transaction_id, v_request_hash
    from public.duk_stock_transactions
    where business_id = p_business_id and idempotency_key = p_idempotency_key
    for update;
    if v_request_hash <> md5(jsonb_build_object(
      'business_id', p_business_id,
      'location_id', p_location_id,
      'transaction_type', p_transaction_type,
      'lines', p_lines
    )::text) then
      raise exception 'Idempotency key was already used with a different request' using errcode = '22023';
    end if;
    return jsonb_build_object('success', true, 'duplicate', true, 'transaction_id', v_transaction_id);
  end if;

  v_line_no := 0;
  for v_line in select value from jsonb_array_elements(p_lines) order by (value ->> 'product_id')::uuid
  loop
    v_line_no := v_line_no + 1;
    v_product_id := (v_line ->> 'product_id')::uuid;
    v_delta := (v_line ->> 'quantity_delta')::numeric;

    if v_delta is null or v_delta = 0 then
      raise exception 'Quantity delta must be non-zero' using errcode = '22023';
    end if;
    if p_transaction_type in ('purchase','sale_return','transfer_in') and v_delta < 0 then
      raise exception 'This transaction type requires a positive quantity delta' using errcode = '22023';
    end if;
    if p_transaction_type in ('sale','purchase_return','damage','expiry','transfer_out') and v_delta > 0 then
      raise exception 'This transaction type requires a negative quantity delta' using errcode = '22023';
    end if;
    if not exists (
      select 1 from public.duk_products p
      where p.business_id = p_business_id and p.id = v_product_id and p.is_active
    ) then
      raise exception 'Product not found or inactive for this business' using errcode = '22023';
    end if;

    insert into public.duk_stock_balances(business_id, product_id, location_id, quantity)
    values (p_business_id, v_product_id, p_location_id, 0)
    on conflict (business_id, product_id, location_id) do nothing;

    select quantity into v_balance
    from public.duk_stock_balances
    where business_id = p_business_id and product_id = v_product_id and location_id = p_location_id
    for update;

    if v_balance + v_delta < 0 then
      raise exception 'Insufficient stock; negative stock is blocked' using errcode = '23514';
    end if;

    insert into public.duk_stock_movements(
      business_id, transaction_id, product_id, location_id, line_no,
      movement_type, quantity_delta, unit
    )
    select p_business_id, v_transaction_id, p.id, p_location_id, v_line_no,
           p_transaction_type, v_delta, p.base_unit
    from public.duk_products p
    where p.business_id = p_business_id and p.id = v_product_id;

    update public.duk_stock_balances
    set quantity = v_balance + v_delta, updated_at = now()
    where business_id = p_business_id and product_id = v_product_id and location_id = p_location_id;
  end loop;

  return jsonb_build_object('success', true, 'duplicate', false, 'transaction_id', v_transaction_id);
end;
$function$;

alter table public.duk_categories enable row level security;
alter table public.duk_products enable row level security;
alter table public.duk_product_barcodes enable row level security;
alter table public.duk_inventory_locations enable row level security;
alter table public.duk_stock_transactions enable row level security;
alter table public.duk_stock_balances enable row level security;
alter table public.duk_stock_movements enable row level security;

create policy duk_categories_owner_select on public.duk_categories
for select to authenticated using (exists (
  select 1 from public.businesses b where b.id = duk_categories.business_id and b.owner_user_id = (select auth.uid())
));
create policy duk_categories_owner_insert on public.duk_categories
for insert to authenticated with check (exists (
  select 1 from public.businesses b where b.id = duk_categories.business_id and b.owner_user_id = (select auth.uid())
));
create policy duk_categories_owner_update on public.duk_categories
for update to authenticated using (exists (
  select 1 from public.businesses b where b.id = duk_categories.business_id and b.owner_user_id = (select auth.uid())
)) with check (exists (
  select 1 from public.businesses b where b.id = duk_categories.business_id and b.owner_user_id = (select auth.uid())
));
create policy duk_categories_owner_delete on public.duk_categories
for delete to authenticated using (exists (
  select 1 from public.businesses b where b.id = duk_categories.business_id and b.owner_user_id = (select auth.uid())
));

create policy duk_products_owner_select on public.duk_products
for select to authenticated using (exists (
  select 1 from public.businesses b where b.id = duk_products.business_id and b.owner_user_id = (select auth.uid())
));
create policy duk_products_owner_insert on public.duk_products
for insert to authenticated with check (exists (
  select 1 from public.businesses b where b.id = duk_products.business_id and b.owner_user_id = (select auth.uid())
));
create policy duk_products_owner_update on public.duk_products
for update to authenticated using (exists (
  select 1 from public.businesses b where b.id = duk_products.business_id and b.owner_user_id = (select auth.uid())
)) with check (exists (
  select 1 from public.businesses b where b.id = duk_products.business_id and b.owner_user_id = (select auth.uid())
));
create policy duk_products_owner_delete on public.duk_products
for delete to authenticated using (exists (
  select 1 from public.businesses b where b.id = duk_products.business_id and b.owner_user_id = (select auth.uid())
));

create policy duk_barcodes_owner_select on public.duk_product_barcodes
for select to authenticated using (exists (
  select 1 from public.businesses b where b.id = duk_product_barcodes.business_id and b.owner_user_id = (select auth.uid())
));
create policy duk_barcodes_owner_insert on public.duk_product_barcodes
for insert to authenticated with check (exists (
  select 1 from public.businesses b where b.id = duk_product_barcodes.business_id and b.owner_user_id = (select auth.uid())
));
create policy duk_barcodes_owner_update on public.duk_product_barcodes
for update to authenticated using (exists (
  select 1 from public.businesses b where b.id = duk_product_barcodes.business_id and b.owner_user_id = (select auth.uid())
)) with check (exists (
  select 1 from public.businesses b where b.id = duk_product_barcodes.business_id and b.owner_user_id = (select auth.uid())
));
create policy duk_barcodes_owner_delete on public.duk_product_barcodes
for delete to authenticated using (exists (
  select 1 from public.businesses b where b.id = duk_product_barcodes.business_id and b.owner_user_id = (select auth.uid())
));

create policy duk_locations_owner_select on public.duk_inventory_locations
for select to authenticated using (exists (
  select 1 from public.businesses b where b.id = duk_inventory_locations.business_id and b.owner_user_id = (select auth.uid())
));
create policy duk_locations_owner_insert on public.duk_inventory_locations
for insert to authenticated with check (exists (
  select 1 from public.businesses b where b.id = duk_inventory_locations.business_id and b.owner_user_id = (select auth.uid())
));
create policy duk_locations_owner_update on public.duk_inventory_locations
for update to authenticated using (exists (
  select 1 from public.businesses b where b.id = duk_inventory_locations.business_id and b.owner_user_id = (select auth.uid())
)) with check (exists (
  select 1 from public.businesses b where b.id = duk_inventory_locations.business_id and b.owner_user_id = (select auth.uid())
));
create policy duk_locations_owner_delete on public.duk_inventory_locations
for delete to authenticated using (exists (
  select 1 from public.businesses b where b.id = duk_inventory_locations.business_id and b.owner_user_id = (select auth.uid())
));

create policy duk_stock_transactions_owner_select on public.duk_stock_transactions
for select to authenticated using (exists (
  select 1 from public.businesses b where b.id = duk_stock_transactions.business_id and b.owner_user_id = (select auth.uid())
));
create policy duk_stock_balances_owner_select on public.duk_stock_balances
for select to authenticated using (exists (
  select 1 from public.businesses b where b.id = duk_stock_balances.business_id and b.owner_user_id = (select auth.uid())
));
create policy duk_stock_movements_owner_select on public.duk_stock_movements
for select to authenticated using (exists (
  select 1 from public.businesses b where b.id = duk_stock_movements.business_id and b.owner_user_id = (select auth.uid())
));

revoke all on public.duk_categories, public.duk_products, public.duk_product_barcodes,
  public.duk_inventory_locations, public.duk_stock_transactions,
  public.duk_stock_balances, public.duk_stock_movements from anon, authenticated;
grant select, insert, update, delete on public.duk_categories, public.duk_products,
  public.duk_product_barcodes, public.duk_inventory_locations to authenticated;
grant select on public.duk_stock_transactions, public.duk_stock_balances,
  public.duk_stock_movements to authenticated;
grant all on public.duk_categories, public.duk_products, public.duk_product_barcodes,
  public.duk_inventory_locations, public.duk_stock_transactions,
  public.duk_stock_balances, public.duk_stock_movements to service_role;

revoke all on function public.duk_post_stock_transaction(uuid, uuid, text, text, jsonb) from public, anon;
grant execute on function public.duk_post_stock_transaction(uuid, uuid, text, text, jsonb) to authenticated, service_role;

commit;
