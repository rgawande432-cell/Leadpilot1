-- Batch 38: tenant-scoped daily collection forecast from customer-agreed promises.
begin;
create or replace view public.duk_customer_collection_promise_forecast
with (security_invoker=true) as
select
 business_id,
 promised_date,
 promise_status,
 count(*)::integer as promise_count,
 coalesce(sum(least(greatest(promised_amount,0),greatest(outstanding_balance,0))),0)::numeric(14,2) as expected_collection_amount
from public.duk_customer_collection_followup_status
group by business_id,promised_date,promise_status;
revoke all on public.duk_customer_collection_promise_forecast from public,anon,authenticated;
grant select on public.duk_customer_collection_promise_forecast to authenticated,service_role;
comment on view public.duk_customer_collection_promise_forecast is
 'Read-only daily collection forecast grouped by business, promise date and current status; amounts capped at current outstanding and security invoker.';
commit;
