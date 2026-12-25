-- Batch 41: transparent, non-automated next-step guidance for the collection queue.
begin;
create or replace view public.duk_customer_collection_priority
with (security_invoker=true) as
with invoice_totals as (
 select business_id,customer_id,max(display_name) as display_name,
  count(*)::integer as open_invoice_count,
  coalesce(sum(greatest(outstanding_balance,0)),0)::numeric(14,2) as total_outstanding,
  max(age_days)::integer as oldest_open_invoice_age_days
 from public.duk_customer_collection_worklist
 group by business_id,customer_id
), promise_totals as (
 select business_id,customer_id,
  count(*) filter(where promise_status='overdue')::integer as overdue_promise_count,
  coalesce(sum(least(greatest(promised_amount,0),greatest(outstanding_balance,0)))
   filter(where promise_status='overdue'),0)::numeric(14,2) as overdue_promise_amount,
  min(promised_date) filter(where promise_status in ('overdue','due_today','upcoming')) as next_promise_date
 from public.duk_customer_collection_followup_status
 group by business_id,customer_id
), combined as (
 select i.business_id,i.customer_id,i.display_name,i.open_invoice_count,i.total_outstanding,
  i.oldest_open_invoice_age_days,
  coalesce(p.overdue_promise_count,0)::integer as overdue_promise_count,
  coalesce(p.overdue_promise_amount,0)::numeric(14,2) as overdue_promise_amount,
  p.next_promise_date
 from invoice_totals i left join promise_totals p
  on p.business_id=i.business_id and p.customer_id=i.customer_id
), prioritized as (
 select *,
  case
   when overdue_promise_count>0 or oldest_open_invoice_age_days>=90 then 'critical'
   when oldest_open_invoice_age_days>=61 then 'high'
   when oldest_open_invoice_age_days>=31 then 'medium'
   else 'standard'
  end as priority_band
 from combined
)
select business_id,customer_id,display_name,open_invoice_count,total_outstanding,
 oldest_open_invoice_age_days,overdue_promise_count,overdue_promise_amount,next_promise_date,priority_band,
 case
  when overdue_promise_count>0 then 'Review the overdue promise and contact the customer manually'
  when oldest_open_invoice_age_days>=90 then 'Review the aged balance and agree a documented next step'
  when oldest_open_invoice_age_days>=61 then 'Contact the customer manually to confirm a payment plan'
  when oldest_open_invoice_age_days>=31 then 'Share the account statement for customer review'
  else 'Monitor the account and confirm any upcoming payment'
 end as suggested_next_step
from prioritized;
revoke all on public.duk_customer_collection_priority from public,anon,authenticated;
grant select on public.duk_customer_collection_priority to authenticated,service_role;
comment on view public.duk_customer_collection_priority is
 'Read-only tenant-scoped collection triage with transparent rules-based suggested next step; suggestions never send messages or post payments.';
commit;
