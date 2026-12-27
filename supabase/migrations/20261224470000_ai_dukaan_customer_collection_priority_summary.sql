-- Batch 41: business-scoped summary of the customer collection priority queue.
begin;
create or replace view public.duk_customer_collection_priority_summary
with (security_invoker=true) as
select business_id,priority_band,
 count(*)::integer as customer_count,
 coalesce(sum(open_invoice_count),0)::integer as open_invoice_count,
 coalesce(sum(total_outstanding),0)::numeric(14,2) as total_outstanding,
 coalesce(sum(overdue_promise_count),0)::integer as overdue_promise_count,
 coalesce(sum(overdue_promise_amount),0)::numeric(14,2) as overdue_promise_amount,
 max(oldest_open_invoice_age_days)::integer as oldest_open_invoice_age_days
from public.duk_customer_collection_priority
group by business_id,priority_band;
revoke all on public.duk_customer_collection_priority_summary from public,anon,authenticated;
grant select on public.duk_customer_collection_priority_summary to authenticated,service_role;
comment on view public.duk_customer_collection_priority_summary is
 'Read-only aggregate of customer collection priority bands; security_invoker preserves underlying tenant RLS.';
commit;
