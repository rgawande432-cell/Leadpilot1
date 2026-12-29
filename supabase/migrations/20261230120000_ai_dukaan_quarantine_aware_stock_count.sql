-- Quarantine-aware physical stock counts and stock-adjustment safeguards.
-- CI applies this migration only to disposable PostgreSQL; never run against production here.
begin;

-- The legacy signature counted gross stock and could bypass lot/quarantine reconciliation.
-- Keep it as an explicit fail-closed compatibility stub for stale clients.
create or replace function public.duk_post_stock_count(
 p_business_id uuid,p_location_id uuid,p_product_id uuid,
 p_expected_quantity numeric,p_counted_quantity numeric,p_idempotency_key text,p_owner_confirmed boolean
) returns jsonb language plpgsql security definer set search_path=''
as $old$
begin
 raise exception 'This stock-count endpoint is retired. Refresh the app and use quarantine-aware stock count.' using errcode='0A000';
end;
$old$;
revoke all on function public.duk_post_stock_count(uuid,uuid,uuid,numeric,numeric,text,boolean) from public,anon,authenticated;

create or replace function public.duk_post_stock_count_quarantine_aware(
 p_business_id uuid,
 p_location_id uuid,
 p_product_id uuid,
 p_expected_gross_quantity numeric,
 p_expected_quarantined_quantity numeric,
 p_counted_quantity numeric,
 p_lot_id uuid,
 p_expected_lot_quantity numeric,
 p_idempotency_key text,
 p_owner_confirmed boolean
) returns jsonb
language plpgsql security definer set search_path=''
as $fn$
declare
 v_user uuid:=auth.uid();
 v_key text:=nullif(trim(p_idempotency_key),'');
 v_hash text;
 v_existing_hash text;
 v_existing_tx uuid;
 v_gross numeric(14,3);
 v_quarantine numeric(14,3);
 v_lot public.duk_expiry_lots%rowtype;
 v_lot_quarantine numeric(14,3);
 v_tracked_count integer;
 v_delta numeric(14,3);
 v_transaction jsonb;
 v_tx uuid;
begin
 if v_user is null or p_owner_confirmed is distinct from true then
  raise exception 'Authenticated owner confirmation is required' using errcode='42501';
 end if;
 if p_business_id is null or not exists(select 1 from public.businesses b where b.id=p_business_id and b.owner_user_id=v_user) then
  raise exception 'Business access denied' using errcode='42501';
 end if;
 if p_location_id is null or p_product_id is null or p_expected_gross_quantity is null
  or p_expected_quarantined_quantity is null or p_counted_quantity is null
  or p_expected_gross_quantity<0 or p_expected_quarantined_quantity<0 or p_counted_quantity<0
  or p_expected_gross_quantity>=100000000000 or p_expected_quarantined_quantity>=100000000000
  or p_counted_quantity>=100000000000
  or p_expected_gross_quantity<>round(p_expected_gross_quantity,3)
  or p_expected_quarantined_quantity<>round(p_expected_quarantined_quantity,3)
  or p_counted_quantity<>round(p_counted_quantity,3)
  or v_key is null or length(v_key) not between 8 and 120 then
  raise exception 'Invalid quarantine-aware stock count details' using errcode='22023';
 end if;
 if not exists(select 1 from public.duk_products p where p.business_id=p_business_id and p.id=p_product_id and p.is_active)
  or not exists(select 1 from public.duk_inventory_locations l where l.business_id=p_business_id and l.id=p_location_id and l.is_active) then
  raise exception 'Active product or location not found for this business' using errcode='22023';
 end if;

 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_business_id::text||':stock-count:'||v_key,0));
 v_hash:=md5(jsonb_build_object('business',p_business_id,'location',p_location_id,'product',p_product_id,
  'expected_gross',p_expected_gross_quantity,'expected_quarantine',p_expected_quarantined_quantity,
  'counted',p_counted_quantity,'lot',p_lot_id,'expected_lot',p_expected_lot_quantity)::text);
 insert into public.duk_stock_count_operations(business_id,idempotency_key,request_hash,created_by)
 values(p_business_id,v_key,v_hash,v_user) on conflict(business_id,idempotency_key) do nothing;
 if not found then
  select request_hash,transaction_id into v_existing_hash,v_existing_tx
  from public.duk_stock_count_operations where business_id=p_business_id and idempotency_key=v_key for update;
  if v_existing_hash is distinct from v_hash then
   raise exception 'Stock count idempotency key reused with different details' using errcode='22023';
  end if;
  return jsonb_build_object('success',true,'duplicate',true,'transaction_id',v_existing_tx);
 end if;

 -- Serialize with quarantine release/write-off before reading outstanding quarantine.
 perform 1 from public.duk_sales_return_lot_dispositions d
 where d.business_id=p_business_id and d.product_id=p_product_id and d.location_id=p_location_id
  and d.disposition='quarantine' order by d.id for update;
 select coalesce(sum(greatest(d.quantity-coalesce(r.resolved_quantity,0),0)),0)
 into v_quarantine
 from public.duk_sales_return_lot_dispositions d
 left join lateral (
  select sum(x.quantity) resolved_quantity from public.duk_sales_return_quarantine_resolutions x
  where x.business_id=d.business_id and x.disposition_id=d.id
 ) r on true
 where d.business_id=p_business_id and d.product_id=p_product_id and d.location_id=p_location_id and d.disposition='quarantine';

 select count(*) into v_tracked_count from public.duk_expiry_lots x
 where x.business_id=p_business_id and x.product_id=p_product_id and x.location_id=p_location_id;
 if p_lot_id is not null then
  select * into v_lot from public.duk_expiry_lots x
  where x.business_id=p_business_id and x.id=p_lot_id and x.product_id=p_product_id and x.location_id=p_location_id for update;
  if not found then raise exception 'Selected lot does not belong to this business, product and location' using errcode='22023'; end if;
 end if;
 insert into public.duk_stock_balances(business_id,product_id,location_id,quantity)
 values(p_business_id,p_product_id,p_location_id,0) on conflict(business_id,product_id,location_id) do nothing;
 select b.quantity into v_gross from public.duk_stock_balances b
 where b.business_id=p_business_id and b.product_id=p_product_id and b.location_id=p_location_id for update;

 if v_gross is distinct from p_expected_gross_quantity or v_quarantine is distinct from p_expected_quarantined_quantity then
  delete from public.duk_stock_count_operations where business_id=p_business_id and idempotency_key=v_key;
  return jsonb_build_object('success',false,'conflict',true,'current_gross_quantity',v_gross,
   'current_quarantined_quantity',v_quarantine,'message','Stock or quarantine changed after count preparation. Refresh and count again.');
 end if;
 if v_quarantine>v_gross then raise exception 'Quarantined quantity exceeds gross stock balance' using errcode='23514'; end if;

 if p_lot_id is null then
  if v_tracked_count>0 then
   raise exception 'Expiry-tracked product requires a physical count for one exact lot; aggregate count is blocked' using errcode='23514';
  end if;
  if p_expected_lot_quantity is not null then raise exception 'Lot quantity must be null for non-lot stock' using errcode='22023'; end if;
  v_delta:=p_counted_quantity-(v_gross-v_quarantine);
 else
  if p_expected_lot_quantity is null or p_expected_lot_quantity<0 or p_expected_lot_quantity<>round(p_expected_lot_quantity,3) then
   raise exception 'Expected lot quantity is required for a lot count' using errcode='22023';
  end if;
  if v_lot.remaining_quantity is distinct from p_expected_lot_quantity then
   delete from public.duk_stock_count_operations where business_id=p_business_id and idempotency_key=v_key;
   return jsonb_build_object('success',false,'conflict',true,'current_gross_quantity',v_gross,
    'current_quarantined_quantity',v_quarantine,'current_lot_quantity',v_lot.remaining_quantity,
    'message','Lot changed after count preparation. Refresh and count again.');
  end if;
  select coalesce(sum(greatest(d.quantity-coalesce(r.resolved_quantity,0),0)),0)
  into v_lot_quarantine
  from public.duk_sales_return_lot_dispositions d
  left join lateral (
   select sum(x.quantity) resolved_quantity from public.duk_sales_return_quarantine_resolutions x
   where x.business_id=d.business_id and x.disposition_id=d.id
  ) r on true
  where d.business_id=p_business_id and d.lot_id=p_lot_id and d.disposition='quarantine';
  if p_counted_quantity+v_lot_quarantine>v_lot.received_quantity then
   raise exception 'Counted saleable lot quantity plus quarantine exceeds original received quantity' using errcode='23514';
  end if;
  v_delta:=p_counted_quantity-v_lot.remaining_quantity;
 end if;

 if v_gross+v_delta<v_quarantine then
  raise exception 'Adjustment would consume quarantined stock; reduce only saleable quantity' using errcode='23514';
 end if;
 if v_delta=0 then
  update public.duk_stock_count_operations set transaction_id=null where business_id=p_business_id and idempotency_key=v_key;
  return jsonb_build_object('success',true,'duplicate',false,'no_change',true,
   'gross_quantity',v_gross,'quarantined_quantity',v_quarantine,'saleable_quantity',v_gross-v_quarantine);
 end if;

 if p_lot_id is not null then
  update public.duk_expiry_lots set remaining_quantity=p_counted_quantity
  where business_id=p_business_id and id=p_lot_id;
 end if;
 v_transaction:=public.duk_post_stock_transaction(p_business_id,p_location_id,'COUNT-'||v_key,
  'manual_adjustment',jsonb_build_array(jsonb_build_object('product_id',p_product_id,'quantity_delta',v_delta)));
 if not coalesce((v_transaction->>'success')::boolean,false) then raise exception 'Physical stock count adjustment failed'; end if;
 v_tx:=nullif(v_transaction->>'transaction_id','')::uuid;
 update public.duk_stock_count_operations set transaction_id=v_tx
 where business_id=p_business_id and idempotency_key=v_key;
 return jsonb_build_object('success',true,'duplicate',false,'no_change',false,'transaction_id',v_tx,
  'gross_quantity',v_gross+v_delta,'quarantined_quantity',v_quarantine,'saleable_quantity',v_gross+v_delta-v_quarantine,
  'lot_quantity',case when p_lot_id is null then null else p_counted_quantity end);
end;
$fn$;

revoke all on function public.duk_post_stock_count_quarantine_aware(uuid,uuid,uuid,numeric,numeric,numeric,uuid,numeric,text,boolean) from public,anon;
grant execute on function public.duk_post_stock_count_quarantine_aware(uuid,uuid,uuid,numeric,numeric,numeric,uuid,numeric,text,boolean) to authenticated;


-- Guard the lower-level manual-adjustment ledger path as well. Expiry-tracked or quarantined
-- stock can only be adjusted through the locked count RPC above, which creates a protected
-- stock_count_operations row before it calls duk_post_stock_transaction.
create or replace function public.duk_guard_manual_adjustment_for_tracked_stock()
returns trigger language plpgsql security definer set search_path=''
as $guard$
declare
 v_key text;
 v_tracked boolean;
 v_quarantined numeric(14,3);
begin
 if new.movement_type<>'manual_adjustment' then return new; end if;
 select t.idempotency_key into v_key from public.duk_stock_transactions t
 where t.business_id=new.business_id and t.id=new.transaction_id;
 select exists(select 1 from public.duk_expiry_lots x
  where x.business_id=new.business_id and x.product_id=new.product_id and x.location_id=new.location_id)
 into v_tracked;
 select coalesce(sum(greatest(d.quantity-coalesce(r.resolved_quantity,0),0)),0)
 into v_quarantined
 from public.duk_sales_return_lot_dispositions d
 left join lateral (
  select sum(x.quantity) resolved_quantity from public.duk_sales_return_quarantine_resolutions x
  where x.business_id=d.business_id and x.disposition_id=d.id
 ) r on true
 where d.business_id=new.business_id and d.product_id=new.product_id
  and d.location_id=new.location_id and d.disposition='quarantine';
 if v_tracked or v_quarantined>0 then
  if v_key is null or left(v_key,6)<>'COUNT-' or not exists(
   select 1 from public.duk_stock_count_operations o
   where o.business_id=new.business_id and o.idempotency_key=substring(v_key from 7)
    and o.created_by=auth.uid() and o.transaction_id is null
  ) then
   raise exception 'Expiry-tracked or quarantined stock requires the quarantine-aware owner-confirmed stock-count workflow' using errcode='23514';
  end if;
 end if;
 return new;
end;
$guard$;
revoke all on function public.duk_guard_manual_adjustment_for_tracked_stock() from public,anon,authenticated;
create trigger duk_guard_tracked_manual_adjustment
 before insert on public.duk_stock_movements
 for each row execute function public.duk_guard_manual_adjustment_for_tracked_stock();

commit;
