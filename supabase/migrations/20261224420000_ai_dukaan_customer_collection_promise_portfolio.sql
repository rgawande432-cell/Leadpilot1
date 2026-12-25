-- Batch 37: tenant-scoped read-only portfolio summary for customer collection promises.
begin;
create or replace view public.duk_customer_collection_promise_portfolio
with (security_invoker=true) as
select
 business_id,
 count(*)::integer as total_promises,
 count(*) filter(where promise_status='overdue')::integer as overdue_promises,
 count(*) filter(where promise_status='due_today')::integer as due_today_promises,
 count(*) filter(where promise_status='upcoming')::integer as upcoming_promises,
 count(*) filter(where promise_status='settled')::integer as settled_promises,
 coalesce(sum(least(promised_amount,outstanding_balance)) filter(where promise_status='overdue'),0)::numeric(14,2) as overdue_promised_amount,
 coalesce(sum(least(promised_amount,outstanding_balance)) filter(where promise_status='due_today'),0)::numeric(14,2) as due_today_promised_amount,
 coalesce(sum(least(promised_amount,outstanding_balance)) filter(where promise_status='upcoming'),0)::numeric(14,2) as upcoming_promised_amount,
 coalesce(sum(least(promised_amount,outstanding_balance)) filter(where promise_status='settled'),0)::numeric(14,2) as settled_promised_amount,
 min(promised_date) filter(where promise_status in ('overdue','due_today','upcoming')) as next_promise_date
from public.duk_customer_collection_followup_status
group by business_id;
revoke all on public.duk_customer_collection_promise_portfolio from public,anon,authenticated;
grant select on public.duk_customer_collection_promise_portfolio to authenticated,service_role;
comment on view public.duk_customer_collection_promise_portfolio is
 'Read-only business-scoped rollup of collection promise status and remaining promise exposure; security invoker.';
commit;
