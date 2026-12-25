-- Batch 36: read-only owner-scoped status board for customer collection promises.
begin;
create or replace view public.duk_customer_collection_followup_status
with (security_invoker=true) as
select
 f.business_id,
 f.id as followup_id,
 f.sale_id,
 f.customer_id,
 c.display_name,
 coalesce(st.invoice_number,s.invoice_number) as invoice_number,
 st.document_date,
 f.promised_date,
 f.promised_amount,
 f.note,
 f.occurred_at,
 st.outstanding_balance,
 case
  when coalesce(st.outstanding_balance,0)<=0 then 'settled'
  when f.promised_date<current_date then 'overdue'
  when f.promised_date=current_date then 'due_today'
  else 'upcoming'
 end as promise_status,
 greatest(0,current_date-f.promised_date)::integer as days_past_promise
from public.duk_customer_collection_followups f
join public.duk_sales s
 on s.business_id=f.business_id and s.id=f.sale_id
join public.duk_customers c
 on c.business_id=f.business_id and c.id=f.customer_id
join public.duk_sale_reconciliation_by_sale st
 on st.business_id=f.business_id and st.sale_id=f.sale_id;
revoke all on public.duk_customer_collection_followup_status from public,anon,authenticated;
grant select on public.duk_customer_collection_followup_status to authenticated,service_role;
comment on view public.duk_customer_collection_followup_status is
 'Read-only promise status derived from immutable owner-confirmed follow-ups and current invoice reconciliation; security invoker and tenant scoped.';
commit;
