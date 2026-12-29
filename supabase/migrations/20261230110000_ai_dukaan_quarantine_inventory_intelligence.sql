-- Separate quarantined returned stock from saleable inventory analytics.
-- Outstanding quarantine is the original immutable quarantine quantity less append-only release/write-off events.
begin;

create or replace view public.duk_low_stock_alerts
with (security_invoker=true) as
select b.business_id,b.product_id,p.name as product_name,p.base_unit,
       b.location_id,l.name as location_name,
       case when coalesce(f.tracked_lot_count,0)>0 then least(greatest(b.quantity-coalesce(q.quarantined_quantity,0),0),coalesce(f.fefo_saleable_quantity,0)) else greatest(b.quantity-coalesce(q.quarantined_quantity,0),0) end::numeric(14,3) as available_quantity,
       (p.reorder_level*coalesce(s.low_stock_multiplier,1)) as alert_threshold,
       greatest((p.reorder_level*coalesce(s.low_stock_multiplier,1))
         - case when coalesce(f.tracked_lot_count,0)>0 then least(greatest(b.quantity-coalesce(q.quarantined_quantity,0),0),coalesce(f.fefo_saleable_quantity,0)) else greatest(b.quantity-coalesce(q.quarantined_quantity,0),0) end,0)::numeric(14,3) as suggested_reorder_quantity,
       coalesce(q.quarantined_quantity,0)::numeric(14,3) as quarantined_quantity
from public.duk_stock_balances b
join public.duk_products p on p.business_id=b.business_id and p.id=b.product_id and p.is_active
join public.duk_inventory_locations l on l.business_id=b.business_id and l.id=b.location_id and l.is_active
left join public.duk_alert_settings s on s.business_id=b.business_id
left join lateral (
 select coalesce(sum(greatest(d.quantity-coalesce(r.resolved_quantity,0),0)),0) as quarantined_quantity
 from public.duk_sales_return_lot_dispositions d
 left join lateral (
  select sum(x.quantity) as resolved_quantity
  from public.duk_sales_return_quarantine_resolutions x
  where x.business_id=d.business_id and x.disposition_id=d.id
 ) r on true
 where d.business_id=b.business_id and d.product_id=b.product_id
  and d.location_id=b.location_id and d.disposition='quarantine'
) q on true
left join lateral (
 select count(*) as tracked_lot_count,
  coalesce(sum(x.remaining_quantity) filter(where x.expires_on>=current_date),0) as fefo_saleable_quantity
 from public.duk_expiry_lots x
 where x.business_id=b.business_id and x.product_id=b.product_id and x.location_id=b.location_id
) f on true
where case when coalesce(f.tracked_lot_count,0)>0 then least(greatest(b.quantity-coalesce(q.quarantined_quantity,0),0),coalesce(f.fefo_saleable_quantity,0)) else greatest(b.quantity-coalesce(q.quarantined_quantity,0),0) end
 <= p.reorder_level*coalesce(s.low_stock_multiplier,1);

create or replace view public.duk_dead_stock_alerts
with (security_invoker=true) as
select b.business_id,b.product_id,p.name as product_name,b.location_id,l.name as location_name,
       case when coalesce(f.tracked_lot_count,0)>0 then least(greatest(b.quantity-coalesce(q.quarantined_quantity,0),0),coalesce(f.fefo_saleable_quantity,0)) else greatest(b.quantity-coalesce(q.quarantined_quantity,0),0) end::numeric(14,3) as available_quantity,
       p.base_unit,
       coalesce(m.last_movement_at,p.created_at) as last_activity_at,
       floor(extract(epoch from (now()-coalesce(m.last_movement_at,p.created_at)))/86400)::integer as inactive_days,
       coalesce(q.quarantined_quantity,0)::numeric(14,3) as quarantined_quantity
from public.duk_stock_balances b
join public.duk_products p on p.business_id=b.business_id and p.id=b.product_id and p.is_active
join public.duk_inventory_locations l on l.business_id=b.business_id and l.id=b.location_id
left join lateral (
 select max(sm.created_at) as last_movement_at from public.duk_stock_movements sm
 where sm.business_id=b.business_id and sm.product_id=b.product_id and sm.location_id=b.location_id
) m on true
left join public.duk_alert_settings s on s.business_id=b.business_id
left join lateral (
 select coalesce(sum(greatest(d.quantity-coalesce(r.resolved_quantity,0),0)),0) as quarantined_quantity
 from public.duk_sales_return_lot_dispositions d
 left join lateral (
  select sum(x.quantity) as resolved_quantity from public.duk_sales_return_quarantine_resolutions x
  where x.business_id=d.business_id and x.disposition_id=d.id
 ) r on true
 where d.business_id=b.business_id and d.product_id=b.product_id
  and d.location_id=b.location_id and d.disposition='quarantine'
) q on true
left join lateral (
 select count(*) as tracked_lot_count,
  coalesce(sum(x.remaining_quantity) filter(where x.expires_on>=current_date),0) as fefo_saleable_quantity
 from public.duk_expiry_lots x
 where x.business_id=b.business_id and x.product_id=b.product_id and x.location_id=b.location_id
) f on true
where case when coalesce(f.tracked_lot_count,0)>0 then least(greatest(b.quantity-coalesce(q.quarantined_quantity,0),0),coalesce(f.fefo_saleable_quantity,0)) else greatest(b.quantity-coalesce(q.quarantined_quantity,0),0) end>0
 and now()-coalesce(m.last_movement_at,p.created_at)>=make_interval(days=>coalesce(s.dead_stock_days,90));

create or replace view public.duk_reorder_recommendations
with (security_invoker=true) as
select b.business_id,b.product_id,p.name as product_name,p.base_unit,b.location_id,l.name as location_name,
       case when coalesce(f.tracked_lot_count,0)>0 then least(greatest(b.quantity-coalesce(q.quarantined_quantity,0),0),coalesce(f.fefo_saleable_quantity,0)) else greatest(b.quantity-coalesce(q.quarantined_quantity,0),0) end::numeric(14,3) as available_quantity,
       p.reorder_level,coalesce(d.avg_daily_demand_30d,0) as avg_daily_demand_30d,
       coalesce(sp.lead_time_days,0) as supplier_lead_time_days,
       greatest(0,ceil((coalesce(d.avg_daily_demand_30d,0)*greatest(coalesce(sp.lead_time_days,0),1))
          + greatest(p.reorder_level,0)-case when coalesce(f.tracked_lot_count,0)>0 then least(greatest(b.quantity-coalesce(q.quarantined_quantity,0),0),coalesce(f.fefo_saleable_quantity,0)) else greatest(b.quantity-coalesce(q.quarantined_quantity,0),0) end))::numeric(14,3) as suggested_quantity,
       sp.supplier_id,sp.supplier_name,sp.last_cost,
       coalesce(q.quarantined_quantity,0)::numeric(14,3) as quarantined_quantity
from public.duk_stock_balances b
join public.duk_products p on p.business_id=b.business_id and p.id=b.product_id and p.is_active
join public.duk_inventory_locations l on l.business_id=b.business_id and l.id=b.location_id and l.is_active
left join public.duk_demand_intelligence d on d.business_id=b.business_id and d.product_id=b.product_id
left join lateral (
 select x.supplier_id,s.name as supplier_name,x.last_cost,x.lead_time_days
 from public.duk_supplier_products x
 join public.duk_suppliers s on s.business_id=x.business_id and s.id=x.supplier_id and s.is_active
 where x.business_id=b.business_id and x.product_id=b.product_id
 order by x.is_preferred desc,x.lead_time_days asc nulls last,s.name asc limit 1
) sp on true
left join lateral (
 select coalesce(sum(greatest(d.quantity-coalesce(r.resolved_quantity,0),0)),0) as quarantined_quantity
 from public.duk_sales_return_lot_dispositions d
 left join lateral (
  select sum(x.quantity) as resolved_quantity from public.duk_sales_return_quarantine_resolutions x
  where x.business_id=d.business_id and x.disposition_id=d.id
 ) r on true
 where d.business_id=b.business_id and d.product_id=b.product_id
  and d.location_id=b.location_id and d.disposition='quarantine'
) q on true
left join lateral (
 select count(*) as tracked_lot_count,
  coalesce(sum(x.remaining_quantity) filter(where x.expires_on>=current_date),0) as fefo_saleable_quantity
 from public.duk_expiry_lots x
 where x.business_id=b.business_id and x.product_id=b.product_id and x.location_id=b.location_id
) f on true
where case when coalesce(f.tracked_lot_count,0)>0 then least(greatest(b.quantity-coalesce(q.quarantined_quantity,0),0),coalesce(f.fefo_saleable_quantity,0)) else greatest(b.quantity-coalesce(q.quarantined_quantity,0),0) end<=p.reorder_level
 and (case when coalesce(f.tracked_lot_count,0)>0 then least(greatest(b.quantity-coalesce(q.quarantined_quantity,0),0),coalesce(f.fefo_saleable_quantity,0)) else greatest(b.quantity-coalesce(q.quarantined_quantity,0),0) end<p.reorder_level
      or coalesce(d.avg_daily_demand_30d,0)>0);

create or replace view public.duk_return_quarantine_alerts
with (security_invoker=true) as
select d.business_id,d.id as disposition_id,d.return_id,d.return_item_id,d.sale_id,
       d.allocation_id,d.lot_id,d.product_id,p.name as product_name,
       d.location_id,l.name as location_name,x.lot_code,x.expires_on,
       d.quantity as original_quarantined_quantity,
       greatest(d.quantity-coalesce(r.resolved_quantity,0),0)::numeric(14,3) as remaining_quarantined_quantity,
       d.occurred_at as quarantined_at,
       greatest(0,floor(extract(epoch from (now()-d.occurred_at))/86400)::integer) as days_quarantined,
       (x.expires_on-current_date)::integer as days_until_expiry,
       case when x.expires_on<current_date then 'expired'
            when x.expires_on<=current_date+30 then 'expiry_risk'
            when now()-d.occurred_at>=interval '14 days' then 'review_overdue'
            when now()-d.occurred_at>=interval '7 days' then 'ageing'
            else 'recent' end as review_status
from public.duk_sales_return_lot_dispositions d
join public.duk_products p on p.business_id=d.business_id and p.id=d.product_id
join public.duk_inventory_locations l on l.business_id=d.business_id and l.id=d.location_id
join public.duk_expiry_lots x on x.business_id=d.business_id and x.id=d.lot_id
left join lateral (
 select sum(z.quantity) as resolved_quantity
 from public.duk_sales_return_quarantine_resolutions z
 where z.business_id=d.business_id and z.disposition_id=d.id
) r on true
where d.disposition='quarantine'
 and greatest(d.quantity-coalesce(r.resolved_quantity,0),0)>0;

grant select on public.duk_low_stock_alerts,public.duk_dead_stock_alerts,
 public.duk_reorder_recommendations,public.duk_return_quarantine_alerts to authenticated,service_role;

commit;
