-- Include posted sales returns in owner-scoped net sale and receivable reconciliation.
-- Additive view columns; no data writes. CI applies only to disposable PostgreSQL 17.
begin;
create or replace view public.duk_sale_reconciliation_summary with (security_invoker=true) as
with sale_totals as (
 select business_id,count(*)::bigint sale_count,coalesce(sum(subtotal),0)::numeric(14,2) sale_amount
 from public.duk_sale_event_headers group by business_id
), sales_return_totals as (
 select r.business_id,count(distinct r.id)::bigint sales_return_count,
        coalesce(sum(i.quantity*i.unit_price),0)::numeric(14,2) sales_returns_total
 from public.duk_sales_returns r join public.duk_sales_return_items i
 on i.business_id=r.business_id and i.return_id=r.id group by r.business_id
), payment_totals as (
 select business_id,count(*)::bigint payment_count,coalesce(sum(amount),0)::numeric(14,2) payments_received
 from public.duk_sale_payment_events group by business_id
), refund_totals as (
 select business_id,count(*)::bigint refund_count,coalesce(sum(amount),0)::numeric(14,2) refunds_total
 from public.duk_sale_payment_refund_events group by business_id
)
select b.id business_id,
 coalesce(s.sale_count,0)::bigint sale_count,
 coalesce(s.sale_amount,0)::numeric(14,2) sale_amount,
 coalesce(p.payment_count,0)::bigint payment_count,
 coalesce(p.payments_received,0)::numeric(14,2) payments_received,
 coalesce(rf.refund_count,0)::bigint refund_count,
 coalesce(rf.refunds_total,0)::numeric(14,2) refunds_total,
 (coalesce(p.payments_received,0)-coalesce(rf.refunds_total,0))::numeric(14,2) net_received,
 greatest(coalesce(s.sale_amount,0)-coalesce(sr.sales_returns_total,0)-coalesce(p.payments_received,0)+coalesce(rf.refunds_total,0),0)::numeric(14,2) outstanding_balance,
 greatest(coalesce(p.payments_received,0)-coalesce(rf.refunds_total,0)-(coalesce(s.sale_amount,0)-coalesce(sr.sales_returns_total,0)),0)::numeric(14,2) customer_credit,
 coalesce(sr.sales_return_count,0)::bigint sales_return_count,
 coalesce(sr.sales_returns_total,0)::numeric(14,2) sales_returns_total,
 greatest(coalesce(s.sale_amount,0)-coalesce(sr.sales_returns_total,0),0)::numeric(14,2) net_sales
from public.businesses b
left join sale_totals s on s.business_id=b.id
left join sales_return_totals sr on sr.business_id=b.id
left join payment_totals p on p.business_id=b.id
left join refund_totals rf on rf.business_id=b.id
where b.owner_user_id=(select auth.uid());
revoke all on public.duk_sale_reconciliation_summary from anon,public;
grant select on public.duk_sale_reconciliation_summary to authenticated,service_role;
comment on view public.duk_sale_reconciliation_summary is
 'Owner-scoped reconciliation over immutable sale, sale-return, payment and refund ledgers; net sales exclude posted sales returns and net receipts exclude refunds.';
commit;
