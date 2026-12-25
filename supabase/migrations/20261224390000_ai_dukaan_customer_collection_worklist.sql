-- Batch 34: invoice-level customer collection worklist; read-only and tenant scoped.
begin;
create or replace view public.duk_customer_collection_worklist
with (security_invoker=true) as
select
 s.business_id,
 s.customer_id,
 c.display_name,
 s.id as sale_id,
 coalesce(st.invoice_number,s.invoice_number) as invoice_number,
 st.document_date,
 st.subtotal as invoice_total,
 st.payment_count,
 st.payments_received,
 st.refund_count,
 st.refunds_total,
 st.net_received,
 st.outstanding_balance,
 greatest(0,current_date-st.document_date)::integer as age_days,
 case
  when current_date-st.document_date between 0 and 30 then '0-30'
  when current_date-st.document_date between 31 and 60 then '31-60'
  when current_date-st.document_date between 61 and 90 then '61-90'
  else '90+'
 end as aging_bucket
from public.duk_sales s
join public.duk_customers c
 on c.business_id=s.business_id and c.id=s.customer_id
join public.duk_sale_reconciliation_by_sale st
 on st.business_id=s.business_id and st.sale_id=s.id
where s.customer_id is not null
 and st.outstanding_balance>0;
revoke all on public.duk_customer_collection_worklist from public,anon,authenticated;
grant select on public.duk_customer_collection_worklist to authenticated,service_role;
comment on view public.duk_customer_collection_worklist is
 'Read-only invoice-level customer collection worklist derived from posted sales and immutable payment/refund ledgers; security invoker and tenant scoped.';
commit;
