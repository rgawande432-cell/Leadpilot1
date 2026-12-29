-- AI Dukaan Manager: reconcile posted customer returns in net profit analytics.
-- Branch-only migration. Never apply to a hosted database without separate approval.
begin;

create or replace view public.duk_profit_summary
with (security_invoker=true) as
with sold as (
 select si.business_id,si.sale_id,si.product_id,p.name as product_name,
        sum(si.quantity)::numeric(14,3) as units_sold,
        sum(si.line_total)::numeric(14,2) as gross_revenue,
        sum(si.quantity*si.unit_cost_snapshot)::numeric(14,2) as cost_of_goods,
        (sum(si.quantity*si.unit_cost_snapshot)/nullif(sum(si.quantity),0))::numeric(14,4) as unit_cost_snapshot
 from public.duk_sale_items si
 join public.duk_sales s on s.business_id=si.business_id and s.id=si.sale_id
 join public.duk_products p on p.business_id=si.business_id and p.id=si.product_id
 group by si.business_id,si.sale_id,si.product_id,p.name
), returned as (
 select r.business_id,r.sale_id,ri.product_id,
        sum(ri.quantity)::numeric(14,3) as returned_units,
        sum(ri.quantity*ri.unit_price)::numeric(14,2) as returned_revenue
 from public.duk_sales_returns r
 join public.duk_sales_return_items ri on ri.business_id=r.business_id and ri.return_id=r.id
 where r.stock_transaction_id is not null
 group by r.business_id,r.sale_id,ri.product_id
), reconciled as (
 select s.*,coalesce(r.returned_units,0)::numeric(14,3) as returned_units,
        coalesce(r.returned_revenue,0)::numeric(14,2) as returned_revenue,
        (coalesce(r.returned_units,0)*s.unit_cost_snapshot)::numeric(14,2) as returned_cost_of_goods
 from sold s
 left join returned r on r.business_id=s.business_id and r.sale_id=s.sale_id and r.product_id=s.product_id
)
select business_id,product_id,product_name,
       sum(units_sold) as units_sold,
       sum(gross_revenue) as gross_revenue,
       sum(cost_of_goods) as cost_of_goods,
       sum(gross_revenue)-sum(cost_of_goods) as gross_profit,
       sum(returned_units)::numeric(14,3) as returned_units,
       sum(returned_revenue)::numeric(14,2) as returned_revenue,
       sum(returned_cost_of_goods)::numeric(14,2) as returned_cost_of_goods,
       sum(units_sold-returned_units)::numeric(14,3) as net_units_sold,
       sum(gross_revenue-returned_revenue)::numeric(14,2) as net_revenue,
       sum(cost_of_goods-returned_cost_of_goods)::numeric(14,2) as net_cost_of_goods,
       (sum(gross_revenue-returned_revenue)-sum(cost_of_goods-returned_cost_of_goods))::numeric(14,2) as net_gross_profit
from reconciled
group by business_id,product_id,product_name;

grant select on public.duk_profit_summary,public.duk_demand_intelligence to authenticated,service_role;

-- Reorder demand must reflect net retained units, not gross sale lines. Aggregate
-- returns by original sale/product first so multiple returns cannot multiply sale rows.
create or replace view public.duk_demand_intelligence
with (security_invoker=true) as
with returned as (
 select r.business_id,r.sale_id,ri.product_id,
        sum(ri.quantity)::numeric(14,3) as returned_units
 from public.duk_sales_returns r
 join public.duk_sales_return_items ri
  on ri.business_id=r.business_id and ri.return_id=r.id
 where r.stock_transaction_id is not null
 group by r.business_id,r.sale_id,ri.product_id
), net_sales as (
 select si.business_id,si.sale_id,si.product_id,p.name as product_name,p.base_unit,
        s.document_date,
        greatest(si.quantity-coalesce(r.returned_units,0),0)::numeric(14,3) as net_units
 from public.duk_sale_items si
 join public.duk_sales s on s.business_id=si.business_id and s.id=si.sale_id
 join public.duk_products p on p.business_id=si.business_id and p.id=si.product_id
 left join returned r on r.business_id=si.business_id
  and r.sale_id=si.sale_id and r.product_id=si.product_id
)
select business_id,product_id,product_name,base_unit,
       sum(net_units) filter(where document_date>=current_date-30) as units_sold_30d,
       sum(net_units) filter(where document_date>=current_date-90) as units_sold_90d,
       round(coalesce(sum(net_units) filter(where document_date>=current_date-30),0)/30.0,3) as avg_daily_demand_30d,
       count(distinct sale_id) filter(where document_date>=current_date-30 and net_units>0) as sales_count_30d
from net_sales
group by business_id,product_id,product_name,base_unit;

grant select on public.duk_demand_intelligence to authenticated,service_role;
comment on view public.duk_demand_intelligence is
 '30/90-day demand uses net retained sale quantities after posted customer returns, grouped by original sale date; used for advisory reorder coverage.';

comment on view public.duk_profit_summary is
 'Gross sales and cost totals plus net units, revenue, cost and gross profit after posted customer returns; returned cost is allocated at the original sale/product weighted sale-time cost snapshot.';
commit;
