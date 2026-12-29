-- Append-only owner-reviewed release/write-off events for quarantined returned stock.
begin;

create table public.duk_sales_return_quarantine_resolutions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  disposition_id uuid not null,
  return_item_id uuid not null,
  allocation_id uuid not null,
  lot_id uuid not null,
  product_id uuid not null,
  location_id uuid not null,
  resolution text not null check(resolution in ('release','writeoff')),
  quantity numeric(14,3) not null check(quantity>0),
  reason text not null check(length(trim(reason)) between 1 and 500),
  idempotency_key text not null check(length(idempotency_key) between 8 and 128),
  request_hash text not null check(request_hash ~ '^[0-9a-f]{32}$'),
  stock_transaction_id uuid,
  actor_user_id uuid references auth.users(id) on delete set null,
  occurred_at timestamptz not null default now(),
  unique(business_id,id),
  unique(business_id,idempotency_key),
  foreign key(business_id,disposition_id) references public.duk_sales_return_lot_dispositions(business_id,id) on delete cascade,
  foreign key(business_id,return_item_id) references public.duk_sales_return_items(business_id,id) on delete cascade,
  foreign key(business_id,allocation_id) references public.duk_expiry_lot_allocations(business_id,id) on delete cascade,
  foreign key(business_id,lot_id) references public.duk_expiry_lots(business_id,id) on delete cascade,
  foreign key(business_id,product_id) references public.duk_products(business_id,id),
  foreign key(business_id,location_id) references public.duk_inventory_locations(business_id,id),
  foreign key(business_id,stock_transaction_id) references public.duk_stock_transactions(business_id,id)
);
create index duk_sales_return_quarantine_resolutions_disposition_idx
 on public.duk_sales_return_quarantine_resolutions(business_id,disposition_id,occurred_at);
alter table public.duk_sales_return_quarantine_resolutions enable row level security;
create policy duk_sales_return_quarantine_resolutions_owner_read
 on public.duk_sales_return_quarantine_resolutions for select to authenticated
 using(exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=(select auth.uid())));
revoke all on public.duk_sales_return_quarantine_resolutions from public,anon,authenticated;
grant select on public.duk_sales_return_quarantine_resolutions to authenticated;
grant all on public.duk_sales_return_quarantine_resolutions to service_role;

create or replace function public.duk_reject_return_quarantine_resolution_mutation()
returns trigger language plpgsql set search_path=''
as $function$
begin
 if tg_op='DELETE' and pg_trigger_depth()>1 then return old; end if;
 raise exception 'Quarantine resolution history is immutable' using errcode='55000';
end;
$function$;
revoke all on function public.duk_reject_return_quarantine_resolution_mutation() from public,anon,authenticated;
create trigger duk_sales_return_quarantine_resolutions_immutable
 before update or delete on public.duk_sales_return_quarantine_resolutions
 for each row execute function public.duk_reject_return_quarantine_resolution_mutation();

create or replace function public.duk_resolve_sales_return_quarantine(
 p_business_id uuid,p_disposition_id uuid,p_quantity numeric,p_resolution text,
 p_reason text,p_idempotency_key text,p_owner_confirmed boolean
) returns jsonb language plpgsql security definer set search_path=''
as $function$
declare
 v_user_id uuid:=auth.uid();
 v_disposition public.duk_sales_return_lot_dispositions%rowtype;
 v_return_item public.duk_sales_return_items%rowtype;
 v_return public.duk_sales_returns%rowtype;
 v_sale public.duk_sales%rowtype;
 v_allocation public.duk_expiry_lot_allocations%rowtype;
 v_lot public.duk_expiry_lots%rowtype;
 v_existing public.duk_sales_return_quarantine_resolutions%rowtype;
 v_hash text;
 v_resolved numeric(14,3);
 v_stock_result jsonb;
 v_stock_transaction_id uuid;
 v_resolution_id uuid;
begin
 if v_user_id is null or p_owner_confirmed is distinct from true then
  raise exception 'Authenticated owner confirmation is required' using errcode='42501';
 end if;
 if p_business_id is null or not exists(select 1 from public.businesses b where b.id=p_business_id and b.owner_user_id=v_user_id) then
  raise exception 'Business access denied' using errcode='42501';
 end if;
 if p_quantity is null or p_quantity<=0 or p_quantity>=100000000000
   or p_resolution is null or p_resolution not in ('release','writeoff')
   or p_reason is null or length(trim(p_reason)) not between 1 and 500
   or p_idempotency_key is null or length(p_idempotency_key) not between 8 and 128 then
  raise exception 'Invalid quarantine resolution details' using errcode='22023';
 end if;
 v_hash:=md5(jsonb_build_object('business',p_business_id,'disposition',p_disposition_id,
   'quantity',p_quantity,'resolution',p_resolution,'reason',p_reason)::text);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_business_id::text||':return-quarantine-resolution:'||p_idempotency_key,0));
 select * into v_existing from public.duk_sales_return_quarantine_resolutions r
  where r.business_id=p_business_id and r.idempotency_key=p_idempotency_key for update;
 if found then
  if v_existing.request_hash<>v_hash then raise exception 'Idempotency key reused with different resolution payload' using errcode='22023'; end if;
  return jsonb_build_object('success',true,'duplicate',true,'resolution_id',v_existing.id,
   'resolution',v_existing.resolution,'quantity',v_existing.quantity,'stock_transaction_id',v_existing.stock_transaction_id);
 end if;

 select * into v_disposition from public.duk_sales_return_lot_dispositions d
  where d.business_id=p_business_id and d.id=p_disposition_id;
 if not found or v_disposition.disposition<>'quarantine' then
  raise exception 'Only an original quarantine decision can be resolved' using errcode='22023';
 end if;
 select * into v_return_item from public.duk_sales_return_items i
  where i.business_id=p_business_id and i.id=v_disposition.return_item_id;
 if not found then raise exception 'Original return item missing' using errcode='23503'; end if;
 select * into v_return from public.duk_sales_returns r
  where r.business_id=p_business_id and r.id=v_disposition.return_id;
 select * into v_sale from public.duk_sales s
  where s.business_id=p_business_id and s.id=v_disposition.sale_id for update;
 if not found or v_sale.location_id<>v_disposition.location_id or v_return.location_id<>v_disposition.location_id then
  raise exception 'Original sale/return location mismatch' using errcode='22023';
 end if;
 select * into v_return from public.duk_sales_returns r
  where r.business_id=p_business_id and r.id=v_disposition.return_id for update;
 select * into v_return_item from public.duk_sales_return_items i
  where i.business_id=p_business_id and i.id=v_disposition.return_item_id for update;
 select * into v_allocation from public.duk_expiry_lot_allocations a
  where a.business_id=p_business_id and a.id=v_disposition.allocation_id
   and a.sale_id=v_disposition.sale_id and a.sale_item_id=v_disposition.sale_item_id
   and a.product_id=v_disposition.product_id and a.location_id=v_disposition.location_id for update;
 if not found then raise exception 'Original FEFO allocation missing' using errcode='23503'; end if;
 select * into v_lot from public.duk_expiry_lots x
  where x.business_id=p_business_id and x.id=v_disposition.lot_id
   and x.product_id=v_disposition.product_id and x.location_id=v_disposition.location_id for update;
 if not found then raise exception 'Original expiry lot missing' using errcode='23503'; end if;

 select coalesce(sum(r.quantity),0) into v_resolved
 from public.duk_sales_return_quarantine_resolutions r
 where r.business_id=p_business_id and r.disposition_id=v_disposition.id;
 if v_resolved+p_quantity>v_disposition.quantity then
  raise exception 'Resolution exceeds remaining quarantined quantity' using errcode='23514';
 end if;
 if p_resolution='release' then
  if v_lot.expires_on<current_date then
   raise exception 'Expired goods cannot be released into saleable FEFO inventory; write off instead' using errcode='23514';
  end if;
  update public.duk_expiry_lots set remaining_quantity=remaining_quantity+p_quantity
   where business_id=p_business_id and id=v_lot.id
    and remaining_quantity+p_quantity<=received_quantity;
  if not found then raise exception 'Release exceeds original lot received quantity' using errcode='23514'; end if;
 else
  v_stock_result:=public.duk_post_stock_transaction(
   p_business_id,v_disposition.location_id,
   pg_catalog.md5('return-quarantine-writeoff:'||p_business_id::text||':'||p_idempotency_key),
   'damage',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
    'product_id',v_disposition.product_id,'quantity_delta',-p_quantity)));
  v_stock_transaction_id:=(v_stock_result->>'transaction_id')::uuid;
 end if;
 insert into public.duk_sales_return_quarantine_resolutions(
  business_id,disposition_id,return_item_id,allocation_id,lot_id,product_id,location_id,
  resolution,quantity,reason,idempotency_key,request_hash,stock_transaction_id,actor_user_id
 ) values(p_business_id,v_disposition.id,v_disposition.return_item_id,v_disposition.allocation_id,
  v_disposition.lot_id,v_disposition.product_id,v_disposition.location_id,p_resolution,p_quantity,
  trim(p_reason),p_idempotency_key,v_hash,v_stock_transaction_id,v_user_id)
 returning id into v_resolution_id;
 return jsonb_build_object('success',true,'duplicate',false,'resolution_id',v_resolution_id,
  'resolution',p_resolution,'quantity',p_quantity,'stock_transaction_id',v_stock_transaction_id);
end;
$function$;
revoke all on function public.duk_resolve_sales_return_quarantine(uuid,uuid,numeric,text,text,text,boolean) from public,anon;
grant execute on function public.duk_resolve_sales_return_quarantine(uuid,uuid,numeric,text,text,text,boolean) to authenticated,service_role;
commit;
