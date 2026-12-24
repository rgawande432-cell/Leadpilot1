-- AI Dukaan Manager Batch 8: reorder recommendations and owner-approved purchase orders.
-- Branch-only migration. Do not apply to any hosted database without separate approval.
begin;

create table public.duk_purchase_orders (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 supplier_id uuid not null,
 location_id uuid not null,
 idempotency_key text not null check(length(idempotency_key) between 8 and 128),
 request_hash text not null check(request_hash ~ '^[0-9a-f]{32}$'),
 status text not null default 'draft' check(status in ('draft','approved','sent','partially_received','received','cancelled')),
 expected_delivery_date date,
 approved_at timestamptz,
 approved_by uuid references auth.users(id) on delete set null,
 sent_at timestamptz,
 received_at timestamptz,
 notes text not null default '',
 subtotal numeric(14,2) not null default 0 check(subtotal>=0),
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(business_id,id),
 unique(business_id,idempotency_key),
 foreign key(business_id,supplier_id) references public.duk_suppliers(business_id,id),
 foreign key(business_id,location_id) references public.duk_inventory_locations(business_id,id)
);
create table public.duk_purchase_order_items (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null,
 purchase_order_id uuid not null,
 product_id uuid not null,
 line_no integer not null check(line_no>0),
 ordered_quantity numeric(14,3) not null check(ordered_quantity>0),
 received_quantity numeric(14,3) not null default 0 check(received_quantity>=0 and received_quantity<=ordered_quantity),
 unit_cost numeric(14,2) not null check(unit_cost>=0),
 line_total numeric(14,2) generated always as(round(ordered_quantity*unit_cost,2)) stored,
 unique(business_id,purchase_order_id,line_no),
 foreign key(business_id,purchase_order_id) references public.duk_purchase_orders(business_id,id) on delete cascade,
 foreign key(business_id,product_id) references public.duk_products(business_id,id)
);
create index duk_purchase_orders_supplier_status_idx
 on public.duk_purchase_orders(business_id,supplier_id,status,created_at desc);
create index duk_purchase_orders_expected_delivery_idx
 on public.duk_purchase_orders(business_id,expected_delivery_date)
 where status in ('approved','sent','partially_received');
create index duk_purchase_order_items_product_idx
 on public.duk_purchase_order_items(business_id,product_id,purchase_order_id);

alter table public.duk_purchase_orders enable row level security;
alter table public.duk_purchase_order_items enable row level security;
create policy duk_purchase_orders_owner_read on public.duk_purchase_orders
 for select to authenticated using (exists(
  select 1 from public.businesses b where b.id=duk_purchase_orders.business_id and b.owner_user_id=(select auth.uid())
 ));
create policy duk_purchase_order_items_owner_read on public.duk_purchase_order_items
 for select to authenticated using (exists(
  select 1 from public.businesses b where b.id=duk_purchase_order_items.business_id and b.owner_user_id=(select auth.uid())
 ));
revoke all on public.duk_purchase_orders,public.duk_purchase_order_items from anon,authenticated;
grant select on public.duk_purchase_orders,public.duk_purchase_order_items to authenticated;
grant all on public.duk_purchase_orders,public.duk_purchase_order_items to service_role;

-- Reorder advice is derived only from posted sales and current ledger balances.
-- It is advisory: no purchase order or stock mutation is created by reading this view.
create or replace view public.duk_reorder_recommendations
with (security_invoker=true) as
select b.business_id,b.product_id,p.name as product_name,p.base_unit,b.location_id,l.name as location_name,
       b.quantity as available_quantity,p.reorder_level,
       coalesce(d.avg_daily_demand_30d,0) as avg_daily_demand_30d,
       coalesce(sp.lead_time_days,0) as supplier_lead_time_days,
       greatest(0,ceil((coalesce(d.avg_daily_demand_30d,0)*greatest(coalesce(sp.lead_time_days,0),1))
          + greatest(p.reorder_level,0) - b.quantity))::numeric(14,3) as suggested_quantity,
       sp.supplier_id,sp.supplier_name,sp.last_cost
from public.duk_stock_balances b
join public.duk_products p on p.business_id=b.business_id and p.id=b.product_id and p.is_active
join public.duk_inventory_locations l on l.business_id=b.business_id and l.id=b.location_id and l.is_active
left join public.duk_demand_intelligence d on d.business_id=b.business_id and d.product_id=b.product_id
left join lateral (
 select x.supplier_id,s.name as supplier_name,x.last_cost,x.lead_time_days
 from public.duk_supplier_products x
 join public.duk_suppliers s on s.business_id=x.business_id and s.id=x.supplier_id and s.is_active
 where x.business_id=b.business_id and x.product_id=b.product_id
 order by x.is_preferred desc, x.lead_time_days asc nulls last, s.name asc
 limit 1
) sp on true
where b.quantity <= p.reorder_level
  and (b.quantity < p.reorder_level or coalesce(d.avg_daily_demand_30d,0)>0);

-- Supplier tracking is based on actual posted purchase documents plus outstanding PO commitments.
create or replace view public.duk_supplier_tracking
with (security_invoker=true) as
select s.business_id,s.id as supplier_id,s.name as supplier_name,s.phone,s.email,s.is_active,
       coalesce(p.purchase_count,0) as posted_purchase_count,
       coalesce(p.total_purchased,0)::numeric(14,2) as total_purchased,
       p.last_purchase_at,
       coalesce(o.open_order_count,0) as open_order_count,
       coalesce(o.open_order_value,0)::numeric(14,2) as open_order_value,
       o.next_expected_delivery
from public.duk_suppliers s
left join lateral (
 select count(*) as purchase_count,sum(x.subtotal) as total_purchased,max(x.created_at) as last_purchase_at
 from public.duk_purchases x where x.business_id=s.business_id and x.supplier_id=s.id
) p on true
left join lateral (
 select count(*) as open_order_count,sum(x.subtotal) as open_order_value,min(x.expected_delivery_date) as next_expected_delivery
 from public.duk_purchase_orders x
 where x.business_id=s.business_id and x.supplier_id=s.id
   and x.status in ('approved','sent','partially_received')
) o on true;

grant select on public.duk_reorder_recommendations,public.duk_supplier_tracking to authenticated,service_role;

create or replace function public.duk_create_purchase_order(
 p_business_id uuid,p_supplier_id uuid,p_location_id uuid,p_idempotency_key text,p_lines jsonb,
 p_expected_delivery_date date default null,p_notes text default '',p_owner_confirmed boolean default false
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,public,auth
as $fn$
declare
 v_user uuid:=auth.uid();v_hash text;v_old_hash text;v_id uuid;v_line jsonb;v_product uuid;
 v_qty numeric(14,3);v_cost numeric(14,2);v_no integer:=0;v_total numeric(14,2):=0;v_count integer;v_distinct integer;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_owner_confirmed is distinct from true then raise exception 'Explicit owner confirmation is required' using errcode='42501'; end if;
 if not exists(select 1 from public.businesses b where b.id=p_business_id and b.owner_user_id=v_user) then
  raise exception 'Business access denied' using errcode='42501';
 end if;
 if p_idempotency_key is null or length(p_idempotency_key) not between 8 and 128 then raise exception 'Invalid idempotency key' using errcode='22023'; end if;
 if jsonb_typeof(p_lines)<>'array' or jsonb_array_length(p_lines) not between 1 and 100 then raise exception 'Purchase order requires 1 to 100 lines' using errcode='22023'; end if;
 if not exists(select 1 from public.duk_suppliers s where s.business_id=p_business_id and s.id=p_supplier_id and s.is_active) then
  raise exception 'Active supplier required' using errcode='22023';
 end if;
 if not exists(select 1 from public.duk_inventory_locations l where l.business_id=p_business_id and l.id=p_location_id and l.is_active) then
  raise exception 'Active inventory location required' using errcode='22023';
 end if;
 select count(*),count(distinct value->>'product_id') into v_count,v_distinct from jsonb_array_elements(p_lines);
 if v_count<>v_distinct then raise exception 'Duplicate product lines are not allowed' using errcode='22023'; end if;
 v_hash:=md5(jsonb_build_object('business',p_business_id,'supplier',p_supplier_id,'location',p_location_id,
  'lines',p_lines,'expected_delivery',p_expected_delivery_date,'notes',p_notes)::text);
 perform pg_advisory_xact_lock(hashtextextended(p_business_id::text||':po:'||p_idempotency_key,0));
 select id,request_hash into v_id,v_old_hash from public.duk_purchase_orders
 where business_id=p_business_id and idempotency_key=p_idempotency_key for update;
 if v_id is not null then
  if v_old_hash<>v_hash then raise exception 'Idempotency key reused with different payload' using errcode='22023'; end if;
  return jsonb_build_object('success',true,'duplicate',true,'purchase_order_id',v_id);
 end if;
 insert into public.duk_purchase_orders(business_id,supplier_id,location_id,idempotency_key,request_hash,
  expected_delivery_date,notes,created_by)
 values(p_business_id,p_supplier_id,p_location_id,p_idempotency_key,v_hash,p_expected_delivery_date,coalesce(p_notes,''),v_user)
 returning id into v_id;
 for v_line in select value from jsonb_array_elements(p_lines) order by (value->>'product_id')::uuid loop
  v_no:=v_no+1;v_product:=(v_line->>'product_id')::uuid;v_qty:=(v_line->>'quantity')::numeric;v_cost:=(v_line->>'unit_cost')::numeric;
  if v_qty is null or v_qty<=0 or v_cost is null or v_cost<0 then raise exception 'Invalid PO quantity or unit cost' using errcode='22023'; end if;
  if not exists(select 1 from public.duk_products p where p.business_id=p_business_id and p.id=v_product and p.is_active) then
   raise exception 'Product not found or inactive for this business' using errcode='22023';
  end if;
  if not exists(select 1 from public.duk_supplier_products sp where sp.business_id=p_business_id and sp.supplier_id=p_supplier_id and sp.product_id=v_product) then
   raise exception 'Supplier is not mapped to every ordered product' using errcode='22023';
  end if;
  insert into public.duk_purchase_order_items(business_id,purchase_order_id,product_id,line_no,ordered_quantity,unit_cost)
  values(p_business_id,v_id,v_product,v_no,v_qty,v_cost);
  v_total:=v_total+round(v_qty*v_cost,2);
 end loop;
 update public.duk_purchase_orders set subtotal=v_total,updated_at=now() where business_id=p_business_id and id=v_id;
 return jsonb_build_object('success',true,'duplicate',false,'purchase_order_id',v_id,'status','draft');
end;
$fn$;

create or replace function public.duk_transition_purchase_order(
 p_business_id uuid,p_purchase_order_id uuid,p_action text,p_owner_confirmed boolean default false
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,public,auth
as $fn$
declare v_user uuid:=auth.uid();v_status text;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_owner_confirmed is distinct from true then raise exception 'Explicit owner confirmation is required' using errcode='42501'; end if;
 if not exists(select 1 from public.businesses b where b.id=p_business_id and b.owner_user_id=v_user) then
  raise exception 'Business access denied' using errcode='42501';
 end if;
 select status into v_status from public.duk_purchase_orders
 where business_id=p_business_id and id=p_purchase_order_id for update;
 if not found then raise exception 'Purchase order not found' using errcode='P0002'; end if;
 if p_action='approve' and v_status='draft' then
  update public.duk_purchase_orders set status='approved',approved_at=now(),approved_by=v_user,updated_at=now()
   where business_id=p_business_id and id=p_purchase_order_id;
 elsif p_action='send' and v_status='approved' then
  update public.duk_purchase_orders set status='sent',sent_at=now(),updated_at=now()
   where business_id=p_business_id and id=p_purchase_order_id;
 elsif p_action='cancel' and v_status in ('draft','approved') then
  update public.duk_purchase_orders set status='cancelled',updated_at=now()
   where business_id=p_business_id and id=p_purchase_order_id;
 else
  raise exception 'Invalid purchase order state transition' using errcode='22023';
 end if;
 return jsonb_build_object('success',true,'status',case when p_action='approve' then 'approved' when p_action='send' then 'sent' else 'cancelled' end);
end;
$fn$;

revoke all on function public.duk_create_purchase_order(uuid,uuid,uuid,text,jsonb,date,text,boolean) from public,anon;
revoke all on function public.duk_transition_purchase_order(uuid,uuid,text,boolean) from public,anon;
grant execute on function public.duk_create_purchase_order(uuid,uuid,uuid,text,jsonb,date,text,boolean) to authenticated,service_role;
grant execute on function public.duk_transition_purchase_order(uuid,uuid,text,boolean) to authenticated,service_role;

commit;
