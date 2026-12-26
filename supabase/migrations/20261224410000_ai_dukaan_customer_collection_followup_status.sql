-- Batch 36: read-only owner-scoped status board with invoice-capped promise allocation.
-- Allocation is recalculated from the live outstanding balance: oldest confirmed promise
-- receives priority, then occurred_at/id provide deterministic tie-breaking. This keeps
-- immutable promise history while preventing reports from summing beyond invoice balance.
begin;
create or replace view public.duk_customer_collection_followup_status
with (security_invoker=true) as
with promise_rows as (
 select f.business_id,f.id as followup_id,f.sale_id,f.customer_id,c.display_name,
  coalesce(st.invoice_number,s.invoice_number) as invoice_number,st.document_date,
  f.promised_date,f.promised_amount,f.note,f.occurred_at,
  greatest(coalesce(st.outstanding_balance,0),0)::numeric(14,2) as outstanding_balance,
  coalesce(sum(f.promised_amount) over (
   partition by f.business_id,f.sale_id
   order by f.occurred_at,f.id
   rows between unbounded preceding and 1 preceding
  ),0)::numeric(14,2) as earlier_promised_amount
 from public.duk_customer_collection_followups f
 join public.duk_sales s on s.business_id=f.business_id and s.id=f.sale_id
 join public.duk_customers c on c.business_id=f.business_id and c.id=f.customer_id
 join public.duk_sale_reconciliation_by_sale st on st.business_id=f.business_id and st.sale_id=f.sale_id
)
select business_id,followup_id,sale_id,customer_id,display_name,invoice_number,document_date,
 promised_date,promised_amount,note,occurred_at,outstanding_balance,
 least(greatest(promised_amount,0),greatest(outstanding_balance-earlier_promised_amount,0))::numeric(14,2)
  as allocated_promise_amount,
 case
  when outstanding_balance<=0 then 'settled'
  when promised_date<current_date then 'overdue'
  when promised_date=current_date then 'due_today'
  else 'upcoming'
 end as promise_status,
 greatest(0,current_date-promised_date)::integer as days_past_promise
from promise_rows;
revoke all on public.duk_customer_collection_followup_status from public,anon,authenticated;
grant select on public.duk_customer_collection_followup_status to authenticated,service_role;
comment on view public.duk_customer_collection_followup_status is
 'Immutable owner-confirmed promises with dynamic invoice-level allocation: oldest promise first; allocated amounts across one invoice never exceed its current outstanding balance. Partial payments automatically reduce allocation; security_invoker preserves tenant RLS.';
commit;
