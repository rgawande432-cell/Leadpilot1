-- Batch 43: read-only manual recovery queue for overdue customer promises.
begin;
create or replace view public.duk_customer_collection_promise_recovery_queue
with (security_invoker=true) as
select business_id,followup_id,sale_id,customer_id,display_name,invoice_number,
 promised_date,promised_amount,note,occurred_at,outstanding_balance,days_past_promise,
 case
  when days_past_promise between 1 and 7 then 'overdue_1_7_days'
  when days_past_promise between 8 and 30 then 'overdue_8_30_days'
  else 'overdue_over_30_days'
 end as recovery_band,
 least(greatest(promised_amount,0),greatest(outstanding_balance,0))::numeric(14,2) as recoverable_promise_amount,
 case
  when days_past_promise>30 then 'Review the long-overdue account and agree a documented recovery plan manually'
  when days_past_promise>=8 then 'Confirm the missed commitment and agree a revised payment date manually'
  else 'Check whether the customer needs the invoice statement or payment details'
 end as suggested_manual_step
from public.duk_customer_collection_followup_status
where promise_status='overdue' and greatest(outstanding_balance,0)>0;
revoke all on public.duk_customer_collection_promise_recovery_queue from public,anon,authenticated;
grant select on public.duk_customer_collection_promise_recovery_queue to authenticated,service_role;
comment on view public.duk_customer_collection_promise_recovery_queue is
 'Read-only manual recovery queue for overdue promises; capped exposure and security_invoker preserve current balances and tenant RLS. No messages or payments are triggered.';
commit;
