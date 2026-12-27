-- Batch 28: complete, read-only customer sale payment reconciliation totals.
-- Branch-only migration; CI applies this to disposable PostgreSQL.
begin;
create or replace view public.duk_sale_reconciliation_summary
with (security_invoker = true)
as
with sale_totals as (
 select business_id, count(*)::bigint as sale_count, coalesce(sum(subtotal),0)::numeric(14,2) as sale_amount
 from public.duk_sale_event_headers group by business_id
), payment_totals as (
 select business_id, count(*)::bigint as payment_count, coalesce(sum(amount),0)::numeric(14,2) as payments_received
 from public.duk_sale_payment_events group by business_id
), refund_totals as (
 select business_id, count(*)::bigint as refund_count, coalesce(sum(amount),0)::numeric(14,2) as refunds_total
 from public.duk_sale_payment_refund_events group by business_id
)
select b.id as business_id,
 coalesce(s.sale_count,0)::bigint as sale_count,
 coalesce(s.sale_amount,0)::numeric(14,2) as sale_amount,
 coalesce(p.payment_count,0)::bigint as payment_count,
 coalesce(p.payments_received,0)::numeric(14,2) as payments_received,
 coalesce(r.refund_count,0)::bigint as refund_count,
 coalesce(r.refunds_total,0)::numeric(14,2) as refunds_total,
 (coalesce(p.payments_received,0)-coalesce(r.refunds_total,0))::numeric(14,2) as net_received,
 greatest(coalesce(s.sale_amount,0)-coalesce(p.payments_received,0)+coalesce(r.refunds_total,0),0)::numeric(14,2) as outstanding_balance,
 greatest(coalesce(p.payments_received,0)-coalesce(r.refunds_total,0)-coalesce(s.sale_amount,0),0)::numeric(14,2) as customer_credit
from public.businesses b
left join sale_totals s on s.business_id=b.id
left join payment_totals p on p.business_id=b.id
left join refund_totals r on r.business_id=b.id
where b.owner_user_id = (select auth.uid());
revoke all on public.duk_sale_reconciliation_summary from anon, public;
grant select on public.duk_sale_reconciliation_summary to authenticated, service_role;
comment on view public.duk_sale_reconciliation_summary is
 'Complete business-level reconciliation totals over immutable sale, payment and refund ledgers; underlying RLS is enforced as the querying role.';
commit;
