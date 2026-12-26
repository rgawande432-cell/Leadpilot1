-- Batch 42: read-only promise lateness segmentation with invoice-deduplicated balances.
begin;
create or replace view public.duk_customer_collection_promise_lateness
with (security_invoker=true) as
with promise_rows as (
 select business_id,sale_id,customer_id,promise_status,
  case
   when promise_status='overdue' and days_past_promise between 1 and 7 then 'overdue_1_7_days'
   when promise_status='overdue' and days_past_promise between 8 and 30 then 'overdue_8_30_days'
   when promise_status='overdue' and days_past_promise>30 then 'overdue_over_30_days'
   else 'not_overdue'
  end as lateness_band,
  allocated_promise_amount,outstanding_balance
 from public.duk_customer_collection_followup_status
), invoice_band_balances as (
 select business_id,promise_status,lateness_band,sale_id,max(outstanding_balance)::numeric(14,2) as outstanding_balance
 from promise_rows group by business_id,promise_status,lateness_band,sale_id
)
select p.business_id,p.promise_status,p.lateness_band,
 count(*)::integer as promise_count,
 count(distinct p.customer_id)::integer as customer_count,
 coalesce(sum(p.allocated_promise_amount),0)::numeric(14,2) as promised_exposure,
 coalesce(max(b.invoice_balance_total),0)::numeric(14,2) as outstanding_balance
from (
 select business_id,promise_status,lateness_band,customer_id,allocated_promise_amount
 from promise_rows
) p
left join lateral (
 select sum(x.outstanding_balance)::numeric(14,2) as invoice_balance_total
 from invoice_band_balances x
 where x.business_id=p.business_id and x.promise_status=p.promise_status and x.lateness_band=p.lateness_band
) b on true
group by p.business_id,p.promise_status,p.lateness_band;
revoke all on public.duk_customer_collection_promise_lateness from public,anon,authenticated;
grant select on public.duk_customer_collection_promise_lateness to authenticated,service_role;
comment on view public.duk_customer_collection_promise_lateness is
 'Read-only promise lateness segmentation; promise exposure is invoice-capped and outstanding balance is deduplicated per invoice within each lateness band.';
commit;
