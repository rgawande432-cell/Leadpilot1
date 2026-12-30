-- AI Dukaan Manager Batch 15: immutable FEFO lot-to-sale allocation audit trail.
-- Branch-only migration; CI applies this only to disposable PostgreSQL.
begin;

create unique index if not exists duk_sale_items_business_id_id_uq
 on public.duk_sale_items(business_id,id);

create table public.duk_expiry_lot_allocations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  sale_id uuid not null,
  sale_item_id uuid not null,
  lot_id uuid not null,
  product_id uuid not null,
  location_id uuid not null,
  lot_code text not null,
  expires_on date not null,
  quantity numeric(14,3) not null check (quantity > 0),
  allocated_at timestamptz not null default now(),
  unique (business_id, sale_item_id, lot_id),
  foreign key (business_id, sale_id) references public.duk_sales(business_id,id) on delete cascade,
  foreign key (business_id, sale_item_id) references public.duk_sale_items(business_id,id) on delete cascade,
  foreign key (business_id, lot_id) references public.duk_expiry_lots(business_id,id),
  foreign key (business_id, product_id) references public.duk_products(business_id,id),
  foreign key (business_id, location_id) references public.duk_inventory_locations(business_id,id)
);
create index duk_expiry_lot_allocations_sale_idx
  on public.duk_expiry_lot_allocations(business_id,sale_id,allocated_at);
create index duk_expiry_lot_allocations_lot_idx
  on public.duk_expiry_lot_allocations(business_id,lot_id,allocated_at);

alter table public.duk_expiry_lot_allocations enable row level security;
create policy duk_expiry_lot_allocations_owner_read
 on public.duk_expiry_lot_allocations for select to authenticated
 using (exists(select 1 from public.businesses b
   where b.id=duk_expiry_lot_allocations.business_id and b.owner_user_id=(select auth.uid())));
revoke all on public.duk_expiry_lot_allocations from public,anon,authenticated;
grant select on public.duk_expiry_lot_allocations to authenticated;
grant all on public.duk_expiry_lot_allocations to service_role;

create or replace function public.duk_reject_expiry_allocation_mutation()
returns trigger language plpgsql set search_path=pg_catalog
as $function$
begin
 if tg_op='DELETE' and pg_trigger_depth()>1 then return old; end if;
 raise exception 'Expiry lot allocation audit records are immutable' using errcode='55000';
end;
$function$;
revoke all on function public.duk_reject_expiry_allocation_mutation() from public,anon,authenticated;
create trigger duk_expiry_lot_allocations_immutable
 before update or delete on public.duk_expiry_lot_allocations
 for each row execute function public.duk_reject_expiry_allocation_mutation();

create or replace function public.duk_consume_expiry_lots_fefo()
returns trigger
language plpgsql
security definer
set search_path=pg_catalog,public,auth
as $function$
declare
 v_location_id uuid;
 v_remaining numeric(14,3);
 v_lot record;
 v_tracked boolean;
 v_take numeric(14,3);
begin
 select s.location_id into v_location_id
 from public.duk_sales s
 where s.business_id=new.business_id and s.id=new.sale_id;
 if v_location_id is null then
  raise exception 'Sale location is required for FEFO lot consumption' using errcode='23503';
 end if;

 select exists(select 1 from public.duk_expiry_lots x
  where x.business_id=new.business_id and x.product_id=new.product_id
   and x.location_id=v_location_id) into v_tracked;
 if not v_tracked then return null; end if;

 v_remaining:=new.quantity;
 for v_lot in
  select x.id,x.remaining_quantity,x.lot_code,x.expires_on
  from public.duk_expiry_lots x
  where x.business_id=new.business_id and x.product_id=new.product_id
   and x.location_id=v_location_id and x.remaining_quantity>0
   and x.expires_on>=current_date
  order by x.expires_on asc,x.created_at asc,x.id asc
  for update
 loop
  exit when v_remaining<=0;
  v_take:=least(v_lot.remaining_quantity,v_remaining);
  update public.duk_expiry_lots
   set remaining_quantity=remaining_quantity-v_take
   where id=v_lot.id and business_id=new.business_id;
  insert into public.duk_expiry_lot_allocations(
   business_id,sale_id,sale_item_id,lot_id,product_id,location_id,
   lot_code,expires_on,quantity
  ) values (
   new.business_id,new.sale_id,new.id,v_lot.id,new.product_id,v_location_id,
   v_lot.lot_code,v_lot.expires_on,v_take
  );
  v_remaining:=v_remaining-v_take;
 end loop;

 if v_remaining>0 then
  raise exception 'Insufficient non-expired lot quantity for FEFO sale; remaining %',v_remaining
   using errcode='23514';
 end if;
 return null;
end;
$function$;
revoke all on function public.duk_consume_expiry_lots_fefo() from public,anon,authenticated;

commit;
