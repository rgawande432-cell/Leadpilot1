-- Batch 33: read-only customer receivables aging, derived from immutable sale/payment/refund ledgers.
begin;
create or replace view public.duk_customer_receivables_aging
with (security_invoker=true) as
select s.business_id,s.customer_id,c.display_name,
 count(*) filter(where st.outstanding_balance>0)::bigint as open_invoice_count,
 coalesce(sum(st.outstanding_balance) filter(where st.outstanding_balance>0),0)::numeric(14,2) as total_outstanding,
 coalesce(sum(st.outstanding_balance) filter(where st.outstanding_balance>0 and current_date-st.document_date between 0 and 30),0)::numeric(14,2) as current_0_30,
 coalesce(sum(st.outstanding_balance) filter(where st.outstanding_balance>0 and current_date-st.document_date between 31 and 60),0)::numeric(14,2) as overdue_31_60,
 coalesce(sum(st.outstanding_balance) filter(where st.outstanding_balance>0 and current_date-st.document_date between 61 and 90),0)::numeric(14,2) as overdue_61_90,
 coalesce(sum(st.outstanding_balance) filter(where st.outstanding_balance>0 and current_date-st.document_date>90),0)::numeric(14,2) as overdue_over_90,
 min(st.document_date) filter(where st.outstanding_balance>0) as oldest_open_invoice_date
from public.duk_sales s
join public.duk_customers c on c.business_id=s.business_id and c.id=s.customer_id
join public.duk_sale_reconciliation_by_sale st on st.business_id=s.business_id and st.sale_id=s.id
where s.customer_id is not null
group by s.business_id,s.customer_id,c.display_name
having coalesce(sum(st.outstanding_balance),0)>0;
revoke all on public.duk_customer_receivables_aging from public,anon,authenticated;
grant select on public.duk_customer_receivables_aging to authenticated,service_role;
comment on view public.duk_customer_receivables_aging is
 'Read-only customer receivables aging from posted invoice and immutable payment/refund ledgers; security invoker and owner scoped.';
commit;
