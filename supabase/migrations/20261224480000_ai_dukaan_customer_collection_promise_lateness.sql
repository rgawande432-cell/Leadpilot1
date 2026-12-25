-- Batch 42: read-only promise lateness segmentation for collection workload review.
begin;
create or replace view public.duk_customer_collection_promise_lateness
with (security_invoker=true) as
select business_id,promise_status,
 case
  when promise_status='overdue' and days_past_promise between 1 and 7 then 'overdue_1_7_days'
  when promise_status='overdue' and days_past_promise between 8 and 30 then 'overdue_8_30_days'
  when promise_status='overdue' and days_past_promise>30 then 'overdue_over_30_days'
  else 'not_overdue'
 end as lateness_band,
 count(*)::integer as promise_count,
 count(distinct customer_id)::integer as customer_count,
 coalesce(sum(least(greatest(promised_amount,0),greatest(outstanding_balance,0))),0)::numeric(14,2) as promised_exposure,
 coalesce(sum(greatest(outstanding_balance,0)),0)::numeric(14,2) as outstanding_balance
from public.duk_customer_collection_followup_status
group by business_id,promise_status,
 case
  when promise_status='overdue' and days_past_promise between 1 and 7 then 'overdue_1_7_days'
  when promise_status='overdue' and days_past_promise between 8 and 30 then 'overdue_8_30_days'
  when promise_status='overdue' and days_past_promise>30 then 'overdue_over_30_days'
  else 'not_overdue'
 end;
revoke all on public.duk_customer_collection_promise_lateness from public,anon,authenticated;
grant select on public.duk_customer_collection_promise_lateness to authenticated,service_role;
comment on view public.duk_customer_collection_promise_lateness is
 'Read-only promise status and lateness segmentation; exposure is capped by current outstanding balance and security_invoker preserves tenant RLS.';
commit;
