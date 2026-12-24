-- AI Dukaan Manager Batch 7: stock intelligence, expiry lots, dead-stock and reporting views.
-- Branch-only migration. Do not apply to production without separate approval.
begin;

create table public.duk_alert_settings (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  low_stock_multiplier numeric(8,3) not null default 1 check (low_stock_multiplier between 0 and 100),
  expiry_warning_days integer not null default 30 check (expiry_warning_days between 0 and 3650),
  dead_stock_days integer not null default 90 check (dead_stock_days between 1 and 3650),
  updated_at timestamptz not null default now()
);

create unique index if not exists duk_purchase_items_business_id_uq
  on public.duk_purchase_items(business_id,id);

create table public.duk_expiry_lots (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  product_id uuid not null,
  location_id uuid not null,
  purchase_id uuid,
  purchase_item_id uuid,
  lot_code text not null check (length(trim(lot_code)) between 1 and 120),
  received_quantity numeric(14,3) not null check (received_quantity > 0),
  remaining_quantity numeric(14,3) not null check (remaining_quantity >= 0 and remaining_quantity <= received_quantity),
  expires_on date not null,
  notes text not null default '',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (business_id, id),
  foreign key (business_id, product_id) references public.duk_products(business_id,id),
  foreign key (business_id, location_id) references public.duk_inventory_locations(business_id,id),
  foreign key (business_id, purchase_id) references public.duk_purchases(business_id,id),
  foreign key (business_id, purchase_item_id) references public.duk_purchase_items(business_id,id)
);
create unique index if not exists duk_expiry_lots_business_location_product_lot_uq
  on public.duk_expiry_lots(business_id,location_id,product_id,lot_code);
create index duk_expiry_lots_due_idx
  on public.duk_expiry_lots(business_id, expires_on, location_id)
  where remaining_quantity > 0;
create index duk_expiry_lots_product_idx
  on public.duk_expiry_lots(business_id, product_id, expires_on);

-- Capture the product cost at sale time so profit reports remain stable when catalogue costs change.
alter table public.duk_sale_items
  add column if not exists unit_cost_snapshot numeric(14,2) not null default 0
  check (unit_cost_snapshot >= 0);
update public.duk_sale_items si
set unit_cost_snapshot=p.cost_price
from public.duk_products p
where p.business_id=si.business_id and p.id=si.product_id
  and si.unit_cost_snapshot=0 and p.cost_price>0;

create or replace function public.duk_capture_sale_cost_snapshot()
returns trigger
language plpgsql
set search_path=pg_catalog,public
as $function$
begin
  if tg_op='UPDATE' then
    if new.unit_cost_snapshot is distinct from old.unit_cost_snapshot then
      raise exception 'Sale-time cost snapshots are immutable' using errcode='55000';
    end if;
    return new;
  end if;
  select p.cost_price into new.unit_cost_snapshot
  from public.duk_products p
  where p.business_id=new.business_id and p.id=new.product_id;
  if not found then
    raise exception 'Sale product does not belong to this business' using errcode='23503';
  end if;
  return new;
end;
$function$;
drop trigger if exists duk_sale_items_cost_snapshot on public.duk_sale_items;
create trigger duk_sale_items_cost_snapshot
before insert or update on public.duk_sale_items
for each row execute function public.duk_capture_sale_cost_snapshot();

-- FEFO lot consumption: tracked products consume the earliest non-expired lots first.
-- If a product has lot records at the sale location, the sale must be fully covered by eligible lots.
create or replace function public.duk_consume_expiry_lots_fefo()
returns trigger
language plpgsql
security definer
set search_path=pg_catalog,public
as $function$
declare
  v_location_id uuid;
  v_remaining numeric(14,3);
  v_lot record;
  v_tracked boolean;
begin
  select s.location_id into v_location_id
  from public.duk_sales s
  where s.business_id=new.business_id and s.id=new.sale_id;
  if v_location_id is null then
    raise exception 'Sale location is required for FEFO lot consumption' using errcode='23503';
  end if;

  select exists(
    select 1 from public.duk_expiry_lots x
    where x.business_id=new.business_id and x.product_id=new.product_id
      and x.location_id=v_location_id
  ) into v_tracked;

  if not v_tracked then return null; end if;

  v_remaining:=new.quantity;
  for v_lot in
    select x.id,x.remaining_quantity
    from public.duk_expiry_lots x
    where x.business_id=new.business_id and x.product_id=new.product_id
      and x.location_id=v_location_id and x.remaining_quantity>0
      and x.expires_on>=current_date
    order by x.expires_on asc,x.created_at asc,x.id asc
    for update
  loop
    exit when v_remaining<=0;
    update public.duk_expiry_lots
      set remaining_quantity=remaining_quantity-least(remaining_quantity,v_remaining)
    where id=v_lot.id and business_id=new.business_id;
    v_remaining:=v_remaining-least(v_lot.remaining_quantity,v_remaining);
  end loop;

  if v_remaining>0 then
    raise exception 'Insufficient non-expired lot quantity for FEFO sale; remaining %',v_remaining
      using errcode='23514';
  end if;
  return null;
end;
$function$;
revoke all on function public.duk_consume_expiry_lots_fefo() from public,anon,authenticated;
drop trigger if exists duk_sale_items_consume_expiry_lots_fefo on public.duk_sale_items;
create trigger duk_sale_items_consume_expiry_lots_fefo
after insert on public.duk_sale_items
for each row execute function public.duk_consume_expiry_lots_fefo();

alter table public.duk_alert_settings enable row level security;
alter table public.duk_expiry_lots enable row level security;

create policy duk_alert_settings_owner_read on public.duk_alert_settings
 for select to authenticated using (exists (
   select 1 from public.businesses b where b.id=duk_alert_settings.business_id and b.owner_user_id=(select auth.uid())
 ));
create policy duk_alert_settings_owner_insert on public.duk_alert_settings
 for insert to authenticated with check (exists (
   select 1 from public.businesses b where b.id=duk_alert_settings.business_id and b.owner_user_id=(select auth.uid())
 ));
create policy duk_alert_settings_owner_update on public.duk_alert_settings
 for update to authenticated using (exists (
   select 1 from public.businesses b where b.id=duk_alert_settings.business_id and b.owner_user_id=(select auth.uid())
 )) with check (exists (
   select 1 from public.businesses b where b.id=duk_alert_settings.business_id and b.owner_user_id=(select auth.uid())
 ));
create policy duk_expiry_lots_owner_read on public.duk_expiry_lots
 for select to authenticated using (exists (
   select 1 from public.businesses b where b.id=duk_expiry_lots.business_id and b.owner_user_id=(select auth.uid())
 ));
create policy duk_expiry_lots_owner_insert on public.duk_expiry_lots
 for insert to authenticated with check (exists (
   select 1 from public.businesses b where b.id=duk_expiry_lots.business_id and b.owner_user_id=(select auth.uid())
 ));
create policy duk_expiry_lots_owner_update on public.duk_expiry_lots
 for update to authenticated using (exists (
   select 1 from public.businesses b where b.id=duk_expiry_lots.business_id and b.owner_user_id=(select auth.uid())
 )) with check (exists (
   select 1 from public.businesses b where b.id=duk_expiry_lots.business_id and b.owner_user_id=(select auth.uid())
 ));

revoke all on public.duk_alert_settings, public.duk_expiry_lots from anon, authenticated;
grant select, insert, update on public.duk_alert_settings, public.duk_expiry_lots to authenticated;
grant all on public.duk_alert_settings, public.duk_expiry_lots to service_role;

-- All views are security-invoker so base-table RLS remains authoritative.
create or replace view public.duk_low_stock_alerts
with (security_invoker=true) as
select b.business_id, b.product_id, p.name as product_name, p.base_unit,
       b.location_id, l.name as location_name, b.quantity as available_quantity,
       (p.reorder_level * coalesce(s.low_stock_multiplier,1)) as alert_threshold,
       greatest((p.reorder_level * coalesce(s.low_stock_multiplier,1))-b.quantity,0) as suggested_reorder_quantity
from public.duk_stock_balances b
join public.duk_products p on p.business_id=b.business_id and p.id=b.product_id and p.is_active
join public.duk_inventory_locations l on l.business_id=b.business_id and l.id=b.location_id and l.is_active
left join public.duk_alert_settings s on s.business_id=b.business_id
where b.quantity <= p.reorder_level * coalesce(s.low_stock_multiplier,1);

create or replace view public.duk_expiry_alerts
with (security_invoker=true) as
select x.business_id, x.id as lot_id, x.product_id, p.name as product_name,
       x.location_id, l.name as location_name, x.lot_code, x.remaining_quantity,
       x.expires_on, (x.expires_on-current_date) as days_until_expiry,
       case when x.expires_on < current_date then 'expired'
            when x.expires_on <= current_date + coalesce(s.expiry_warning_days,30) then 'expiring_soon'
            else 'ok' end as alert_type
from public.duk_expiry_lots x
join public.duk_products p on p.business_id=x.business_id and p.id=x.product_id
join public.duk_inventory_locations l on l.business_id=x.business_id and l.id=x.location_id
left join public.duk_alert_settings s on s.business_id=x.business_id
where x.remaining_quantity > 0
  and x.expires_on <= current_date + coalesce(s.expiry_warning_days,30);

create or replace view public.duk_dead_stock_alerts
with (security_invoker=true) as
select b.business_id,b.product_id,p.name as product_name,b.location_id,l.name as location_name,
       b.quantity as available_quantity,p.base_unit,
       coalesce(m.last_movement_at, p.created_at) as last_activity_at,
       floor(extract(epoch from (now()-coalesce(m.last_movement_at,p.created_at)))/86400)::integer as inactive_days
from public.duk_stock_balances b
join public.duk_products p on p.business_id=b.business_id and p.id=b.product_id and p.is_active
join public.duk_inventory_locations l on l.business_id=b.business_id and l.id=b.location_id
left join lateral (
  select max(sm.created_at) as last_movement_at
  from public.duk_stock_movements sm
  where sm.business_id=b.business_id and sm.product_id=b.product_id and sm.location_id=b.location_id
) m on true
left join public.duk_alert_settings s on s.business_id=b.business_id
where b.quantity > 0
  and now()-coalesce(m.last_movement_at,p.created_at) >= make_interval(days=>coalesce(s.dead_stock_days,90));

-- Demand intelligence is based on posted sale lines only. It is descriptive, not an autonomous forecast.
create or replace view public.duk_demand_intelligence
with (security_invoker=true) as
select si.business_id,si.product_id,p.name as product_name,p.base_unit,
       sum(si.quantity) filter (where s.document_date >= current_date-30) as units_sold_30d,
       sum(si.quantity) filter (where s.document_date >= current_date-90) as units_sold_90d,
       round(coalesce(sum(si.quantity) filter (where s.document_date >= current_date-30),0)/30.0,3) as avg_daily_demand_30d,
       count(distinct s.id) filter (where s.document_date >= current_date-30) as sales_count_30d
from public.duk_sale_items si
join public.duk_sales s on s.business_id=si.business_id and s.id=si.sale_id
join public.duk_products p on p.business_id=si.business_id and p.id=si.product_id
group by si.business_id,si.product_id,p.name,p.base_unit;

-- Gross profit uses the immutable sale-time cost snapshot, not today's catalogue cost.
create or replace view public.duk_profit_summary
with (security_invoker=true) as
select si.business_id,si.product_id,p.name as product_name,
       sum(si.quantity) as units_sold,
       sum(si.line_total) as gross_revenue,
       sum(si.quantity*si.unit_cost_snapshot) as cost_of_goods,
       sum(si.line_total)-sum(si.quantity*si.unit_cost_snapshot) as gross_profit
from public.duk_sale_items si
join public.duk_sales s on s.business_id=si.business_id and s.id=si.sale_id
join public.duk_products p on p.business_id=si.business_id and p.id=si.product_id
group by si.business_id,si.product_id,p.name;

grant select on public.duk_low_stock_alerts,public.duk_expiry_alerts,
 public.duk_dead_stock_alerts,public.duk_demand_intelligence,public.duk_profit_summary
to authenticated,service_role;

commit;
