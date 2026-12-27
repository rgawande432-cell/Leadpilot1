-- Batch 44: tenant-scoped daily overdue promise recovery summary.
begin;
create or replace view public.duk_customer_collection_promise_recovery_summary
with (security_invoker=true) as
select business_id,recovery_band,
 count(*)::integer as overdue_promise_count,
 count(distinct customer_id)::integer as affected_customer_count,
 sum(recoverable_promise_amount)::numeric(14,2) as recoverable_exposure,
 max(days_past_promise)::integer as max_days_past_promise,
 min(promised_date) as oldest_promised_date
from public.duk_customer_collection_promise_recovery_queue
group by business_id,recovery_band;
revoke all on public.duk_customer_collection_promise_recovery_summary from public,anon,authenticated;
grant select on public.duk_customer_collection_promise_recovery_summary to authenticated,service_role;
comment on view public.duk_customer_collection_promise_recovery_summary is
 'Read-only tenant-scoped summary of overdue recovery queue by lateness band; inherits security_invoker and current-balance caps.';
commit;
