-- Batch 39: customer-level promise exposure without double-counting invoice balances.
begin;
create or replace view public.duk_customer_collection_promise_exposure
with (security_invoker=true) as
with invoice_balances as (
 select business_id,customer_id,sale_id,max(greatest(coalesce(outstanding_balance,0),0))::numeric(14,2) as outstanding_balance
 from public.duk_customer_collection_followup_status
 group by business_id,customer_id,sale_id
), invoice_totals as (
 select business_id,customer_id,count(*)::integer as open_invoice_count,
  coalesce(sum(outstanding_balance),0)::numeric(14,2) as outstanding_balance
 from invoice_balances group by business_id,customer_id
), promise_totals as (
 select business_id,customer_id,max(display_name) as display_name,
  count(*)::integer as promise_count,
  count(*) filter(where promise_status='overdue')::integer as overdue_promises,
  count(distinct sale_id)::integer as promised_invoice_count,
  coalesce(sum(least(greatest(promised_amount,0),greatest(outstanding_balance,0))),0)::numeric(14,2) as promised_amount,
  coalesce(sum(least(greatest(promised_amount,0),greatest(outstanding_balance,0))) filter(where promise_status='overdue'),0)::numeric(14,2) as overdue_promised_amount,
  min(promised_date) filter(where promise_status in ('overdue','due_today','upcoming')) as next_promise_date
 from public.duk_customer_collection_followup_status
 group by business_id,customer_id
)
select p.business_id,p.customer_id,p.display_name,p.promise_count,p.overdue_promises,
 p.promised_invoice_count,coalesce(i.open_invoice_count,0)::integer as open_invoice_count,
 coalesce(i.outstanding_balance,0)::numeric(14,2) as outstanding_balance,
 p.promised_amount,p.overdue_promised_amount,p.next_promise_date
from promise_totals p left join invoice_totals i
 on i.business_id=p.business_id and i.customer_id=p.customer_id;
revoke all on public.duk_customer_collection_promise_exposure from public,anon,authenticated;
grant select on public.duk_customer_collection_promise_exposure to authenticated,service_role;
comment on view public.duk_customer_collection_promise_exposure is
 'Read-only customer-level promise and open-invoice exposure; invoice balances are deduplicated by sale and security_invoker enforces tenant RLS.';
commit;
