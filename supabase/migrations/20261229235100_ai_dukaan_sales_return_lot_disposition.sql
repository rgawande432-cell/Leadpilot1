-- Owner-confirmed, allocation-traced disposition for expiry-tracked customer returns.
-- Branch-only migration. CI applies this to disposable PostgreSQL only.
begin;

-- Every posted return line is linked to the exact original sale line.
create unique index if not exists duk_sale_items_business_id_product_id_id_uq
  on public.duk_sale_items(business_id,product_id,id);
alter table public.duk_sales_return_items
  add column if not exists original_sale_item_id uuid;

update public.duk_sales_return_items ri
set original_sale_item_id = (
  select si.id
  from public.duk_sales_returns r
  join public.duk_sale_items si
    on si.business_id=r.business_id
   and si.sale_id=r.sale_id
   and si.product_id=ri.product_id
  where r.business_id=ri.business_id and r.id=ri.return_id
)
where ri.original_sale_item_id is null;

do $validate$
begin
  if exists(select 1 from public.duk_sales_return_items where original_sale_item_id is null) then
    raise exception 'Cannot trace an existing sale return line to exactly one original sale item; resolve history before applying disposition migration';
  end if;
end;
$validate$;

alter table public.duk_sales_return_items
  alter column original_sale_item_id set not null;
create index if not exists duk_sales_return_items_original_sale_item_idx
  on public.duk_sales_return_items(business_id,original_sale_item_id);
create unique index if not exists duk_sales_return_items_business_id_id_uq
  on public.duk_sales_return_items(business_id,id);
create unique index if not exists duk_sales_return_items_business_return_id_product_uq
  on public.duk_sales_return_items(business_id,return_id,id,product_id);
alter table public.duk_sales_return_items
  add constraint duk_sales_return_items_original_sale_line_fk
  foreign key(business_id,product_id,original_sale_item_id)
  references public.duk_sale_items(business_id,product_id,id) on delete cascade;

create or replace function public.duk_link_sales_return_to_original_line()
returns trigger
language plpgsql
set search_path=''
as $function$
declare
  v_sale_id uuid;
  v_original_sale_item_id uuid;
begin
  select r.sale_id into v_sale_id
  from public.duk_sales_returns r
  where r.business_id=new.business_id and r.id=new.return_id;
  if v_sale_id is null then
    raise exception 'Sales return header not found for return item' using errcode='23503';
  end if;
  select si.id into v_original_sale_item_id
  from public.duk_sale_items si
  where si.business_id=new.business_id
    and si.sale_id=v_sale_id
    and si.product_id=new.product_id;
  if v_original_sale_item_id is null then
    raise exception 'Original sale line not found for returned product' using errcode='23503';
  end if;
  if new.original_sale_item_id is not null
     and new.original_sale_item_id is distinct from v_original_sale_item_id then
    raise exception 'Return line cannot be linked to another sale item' using errcode='23514';
  end if;
  new.original_sale_item_id:=v_original_sale_item_id;
  return new;
end;
$function$;

drop trigger if exists duk_sales_return_item_original_line on public.duk_sales_return_items;
create trigger duk_sales_return_item_original_line
before insert or update of business_id,return_id,product_id,original_sale_item_id
on public.duk_sales_return_items
for each row execute function public.duk_link_sales_return_to_original_line();
revoke all on function public.duk_link_sales_return_to_original_line() from public,anon,authenticated;

create unique index if not exists duk_expiry_lot_allocations_business_id_id_uq
  on public.duk_expiry_lot_allocations(business_id,id);
create table public.duk_sales_return_lot_dispositions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  return_id uuid not null,
  return_item_id uuid not null,
  sale_id uuid not null,
  sale_item_id uuid not null,
  allocation_id uuid not null,
  lot_id uuid not null,
  product_id uuid not null,
  location_id uuid not null,
  disposition text not null check(disposition in('restock','quarantine','damage')),
  quantity numeric(14,3) not null check(quantity>0),
  reason text not null check(length(trim(reason)) between 1 and 500),
  idempotency_key text not null check(length(idempotency_key) between 8 and 128),
  request_hash text not null check(request_hash ~ '^[0-9a-f]{32}$'),
  stock_transaction_id uuid,
  actor_user_id uuid references auth.users(id) on delete set null,
  occurred_at timestamptz not null default now(),
  unique(business_id,id),
  unique(business_id,idempotency_key),
  foreign key(business_id,return_id) references public.duk_sales_returns(business_id,id) on delete cascade,
  foreign key(business_id,return_item_id) references public.duk_sales_return_items(business_id,id) on delete cascade,
  foreign key(business_id,sale_id) references public.duk_sales(business_id,id) on delete cascade,
  foreign key(business_id,sale_item_id) references public.duk_sale_items(business_id,id) on delete cascade,
  foreign key(business_id,allocation_id) references public.duk_expiry_lot_allocations(business_id,id) on delete cascade,
  foreign key(business_id,lot_id) references public.duk_expiry_lots(business_id,id) on delete cascade,
  foreign key(business_id,product_id) references public.duk_products(business_id,id),
  foreign key(business_id,location_id) references public.duk_inventory_locations(business_id,id),
  foreign key(business_id,stock_transaction_id) references public.duk_stock_transactions(business_id,id)
);
create index duk_sales_return_lot_dispositions_item_idx
  on public.duk_sales_return_lot_dispositions(business_id,return_item_id,occurred_at);
create index duk_sales_return_lot_dispositions_allocation_idx
  on public.duk_sales_return_lot_dispositions(business_id,allocation_id,occurred_at);

alter table public.duk_sales_return_lot_dispositions enable row level security;
create policy duk_sales_return_lot_dispositions_owner_read
  on public.duk_sales_return_lot_dispositions
  for select to authenticated
  using(exists(
    select 1 from public.businesses b
    where b.id=duk_sales_return_lot_dispositions.business_id
      and b.owner_user_id=(select auth.uid())
  ));
revoke all on public.duk_sales_return_lot_dispositions from public,anon,authenticated;
grant select on public.duk_sales_return_lot_dispositions to authenticated;
grant all on public.duk_sales_return_lot_dispositions to service_role;

create or replace function public.duk_reject_sales_return_lot_disposition_mutation()
returns trigger
language plpgsql
set search_path=''
as $function$
begin
  if tg_op='DELETE' and pg_trigger_depth()>1 then return old; end if;
  raise exception 'Sales return lot disposition history is immutable' using errcode='55000';
end;
$function$;
revoke all on function public.duk_reject_sales_return_lot_disposition_mutation() from public,anon,authenticated;
create trigger duk_sales_return_lot_dispositions_immutable
before update or delete on public.duk_sales_return_lot_dispositions
for each row execute function public.duk_reject_sales_return_lot_disposition_mutation();

create or replace function public.duk_dispose_sales_return_lot(
  p_business_id uuid,
  p_return_item_id uuid,
  p_allocation_id uuid,
  p_quantity numeric,
  p_disposition text,
  p_reason text,
  p_idempotency_key text,
  p_owner_confirmed boolean
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_user_id uuid:=auth.uid();
  v_return public.duk_sales_returns%rowtype;
  v_return_item public.duk_sales_return_items%rowtype;
  v_sale public.duk_sales%rowtype;
  v_sale_item public.duk_sale_items%rowtype;
  v_allocation public.duk_expiry_lot_allocations%rowtype;
  v_lot public.duk_expiry_lots%rowtype;
  v_existing public.duk_sales_return_lot_dispositions%rowtype;
  v_hash text;
  v_item_disposed numeric(14,3);
  v_allocation_disposed numeric(14,3);
  v_stock_result jsonb;
  v_stock_transaction_id uuid;
  v_disposition_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;
  if p_owner_confirmed is distinct from true then
    raise exception 'Explicit owner confirmation is required' using errcode='42501';
  end if;
  if p_business_id is null or not exists(
    select 1 from public.businesses b where b.id=p_business_id and b.owner_user_id=v_user_id
  ) then
    raise exception 'Business access denied' using errcode='42501';
  end if;
  if p_quantity is null or p_quantity<=0 or p_quantity>=100000000000
     or p_disposition is null or p_disposition not in('restock','quarantine','damage')
     or p_reason is null or length(trim(p_reason)) not between 1 and 500
     or p_idempotency_key is null or length(p_idempotency_key) not between 8 and 128 then
    raise exception 'Invalid return lot disposition details' using errcode='22023';
  end if;

  v_hash:=md5(jsonb_build_object(
    'business',p_business_id,'return_item',p_return_item_id,'allocation',p_allocation_id,
    'quantity',p_quantity,'disposition',p_disposition,'reason',p_reason
  )::text);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_business_id::text||':return-lot-disposition:'||p_idempotency_key,0));
  select * into v_existing
  from public.duk_sales_return_lot_dispositions d
  where d.business_id=p_business_id and d.idempotency_key=p_idempotency_key
  for update;
  if found then
    if v_existing.request_hash<>v_hash then
      raise exception 'Idempotency key reused with different disposition payload' using errcode='22023';
    end if;
    return jsonb_build_object('success',true,'duplicate',true,'disposition_id',v_existing.id,
      'disposition',v_existing.disposition,'quantity',v_existing.quantity,
      'stock_transaction_id',v_existing.stock_transaction_id);
  end if;

  -- Lock the original sale first: this serializes with sale-return posting and other
  -- dispositions against sibling return lines from the same sale.
  select * into v_return_item
  from public.duk_sales_return_items i
  where i.business_id=p_business_id and i.id=p_return_item_id;
  if not found then raise exception 'Return item not found in this business' using errcode='22023'; end if;

  select * into v_return
  from public.duk_sales_returns r
  where r.business_id=p_business_id and r.id=v_return_item.return_id;
  if not found or v_return.stock_transaction_id is null then
    raise exception 'A posted customer return is required before lot disposition' using errcode='22023';
  end if;

  select * into v_sale
  from public.duk_sales s
  where s.business_id=p_business_id and s.id=v_return.sale_id
  for update;
  if not found or v_sale.location_id<>v_return.location_id then
    raise exception 'Original sale and return location mismatch' using errcode='22023';
  end if;

  -- Match the sale-return posting lock order: original sale, return header, return line.
  select * into v_return
  from public.duk_sales_returns r
  where r.business_id=p_business_id and r.id=v_return_item.return_id
  for update;
  if not found or v_return.stock_transaction_id is null then
    raise exception 'A posted customer return is required before lot disposition' using errcode='22023';
  end if;

  select * into v_return_item
  from public.duk_sales_return_items i
  where i.business_id=p_business_id and i.id=p_return_item_id
  for update;
  select * into v_sale_item
  from public.duk_sale_items si
  where si.business_id=p_business_id and si.id=v_return_item.original_sale_item_id
    and si.sale_id=v_return.sale_id and si.product_id=v_return_item.product_id
  for update;
  if not found then raise exception 'Return item is not linked to its original sale line' using errcode='23503'; end if;

  select * into v_allocation
  from public.duk_expiry_lot_allocations a
  where a.business_id=p_business_id and a.id=p_allocation_id
    and a.sale_id=v_return.sale_id and a.sale_item_id=v_sale_item.id
    and a.product_id=v_return_item.product_id and a.location_id=v_return.location_id
  for update;
  if not found then raise exception 'Original sale lot allocation not found for this return line' using errcode='22023'; end if;

  select * into v_lot
  from public.duk_expiry_lots x
  where x.business_id=p_business_id and x.id=v_allocation.lot_id
    and x.product_id=v_allocation.product_id and x.location_id=v_allocation.location_id
  for update;
  if not found then raise exception 'Original expiry lot is no longer available' using errcode='23503'; end if;

  select coalesce(sum(d.quantity),0) into v_item_disposed
  from public.duk_sales_return_lot_dispositions d
  where d.business_id=p_business_id and d.return_item_id=v_return_item.id;
  select coalesce(sum(d.quantity),0) into v_allocation_disposed
  from public.duk_sales_return_lot_dispositions d
  where d.business_id=p_business_id and d.allocation_id=v_allocation.id;

  if v_item_disposed+p_quantity>v_return_item.quantity then
    raise exception 'Disposition exceeds the quantity on this posted return line' using errcode='23514';
  end if;
  if v_allocation_disposed+p_quantity>v_allocation.quantity then
    raise exception 'Cumulative dispositions exceed the quantity originally allocated from this lot' using errcode='23514';
  end if;
  if p_disposition='restock' and v_lot.expires_on<current_date then
    raise exception 'Expired goods cannot be restocked into saleable FEFO inventory; quarantine or record damage instead' using errcode='23514';
  end if;

  if p_disposition='restock' then
    update public.duk_expiry_lots
    set remaining_quantity=remaining_quantity+p_quantity
    where business_id=p_business_id and id=v_lot.id
      and remaining_quantity+p_quantity<=received_quantity;
    if not found then raise exception 'Restock would exceed original lot receipt quantity' using errcode='23514'; end if;
  elsif p_disposition='damage' then
    v_stock_result:=public.duk_post_stock_transaction(
      p_business_id,v_return.location_id,
      pg_catalog.md5('return-lot-damage:'||p_business_id::text||':'||p_idempotency_key),
      'damage',
      pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'product_id',v_return_item.product_id,'quantity_delta',-p_quantity
      ))
    );
    v_stock_transaction_id:=(v_stock_result->>'transaction_id')::uuid;
  end if;

  insert into public.duk_sales_return_lot_dispositions(
    business_id,return_id,return_item_id,sale_id,sale_item_id,allocation_id,lot_id,
    product_id,location_id,disposition,quantity,reason,idempotency_key,request_hash,
    stock_transaction_id,actor_user_id
  ) values(
    p_business_id,v_return.id,v_return_item.id,v_return.sale_id,v_sale_item.id,
    v_allocation.id,v_lot.id,v_return_item.product_id,v_return.location_id,
    p_disposition,p_quantity,trim(p_reason),p_idempotency_key,v_hash,
    v_stock_transaction_id,v_user_id
  ) returning id into v_disposition_id;

  return jsonb_build_object('success',true,'duplicate',false,'disposition_id',v_disposition_id,
    'disposition',p_disposition,'quantity',p_quantity,'stock_transaction_id',v_stock_transaction_id);
end;
$function$;

revoke all on function public.duk_dispose_sales_return_lot(uuid,uuid,uuid,numeric,text,text,text,boolean) from public,anon;
grant execute on function public.duk_dispose_sales_return_lot(uuid,uuid,uuid,numeric,text,text,text,boolean) to authenticated,service_role;

commit;
