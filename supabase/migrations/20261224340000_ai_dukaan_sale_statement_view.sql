-- Batch 29: per-sale customer account statements derived from immutable ledgers.
-- Read-only view; applies only in disposable PostgreSQL CI.
begin;
create or replace view public.duk_sale_reconciliation_by_sale
with (security_invoker = true)
as
with payment_totals as (
 select business_id,sale_id,count(*)::bigint as payment_count,
        coalesce(sum(amount),0)::numeric(14,2) as payments_received
 from public.duk_sale_payment_events
 group by business_id,sale_id
), refund_totals as (
 select business_id,sale_id,count(*)::bigint as refund_count,
        coalesce(sum(amount),0)::numeric(14,2) as refunds_total
 from public.duk_sale_payment_refund_events
 group by business_id,sale_id
)
select h.business_id,h.sale_id,h.invoice_number,h.document_date,h.subtotal,h.captured_at,
 coalesce(p.payment_count,0)::bigint as payment_count,
 coalesce(p.payments_received,0)::numeric(14,2) as payments_received,
 coalesce(r.refund_count,0)::bigint as refund_count,
 coalesce(r.refunds_total,0)::numeric(14,2) as refunds_total,
 (coalesce(p.payments_received,0)-coalesce(r.refunds_total,0))::numeric(14,2) as net_received,
 greatest(h.subtotal-coalesce(p.payments_received,0)+coalesce(r.refunds_total,0),0)::numeric(14,2) as outstanding_balance,
 greatest(coalesce(p.payments_received,0)-coalesce(r.refunds_total,0)-h.subtotal,0)::numeric(14,2) as customer_credit
from public.duk_sale_event_headers h
join public.businesses b on b.id=h.business_id
left join payment_totals p on p.business_id=h.business_id and p.sale_id=h.sale_id
left join refund_totals r on r.business_id=h.business_id and r.sale_id=h.sale_id
where b.owner_user_id=(select auth.uid());
revoke all on public.duk_sale_reconciliation_by_sale from anon,public;
grant select on public.duk_sale_reconciliation_by_sale to authenticated,service_role;
comment on view public.duk_sale_reconciliation_by_sale is
 'Per-sale statement from immutable posted-sale headers and separately aggregated payment/refund ledgers; owner scoped and read-only.';
commit;
