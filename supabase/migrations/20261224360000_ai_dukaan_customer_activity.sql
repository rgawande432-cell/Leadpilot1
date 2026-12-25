-- Batch 31: tenant-scoped customer account activity timeline.
-- Branch-only migration; CI applies this only to disposable PostgreSQL.
begin;
create or replace view public.duk_customer_account_activity
with (security_invoker=true) as
select s.business_id,s.customer_id,'sale_invoice'::text as event_type,s.id as event_id,
 s.created_at as occurred_at,s.id as sale_id,s.subtotal as amount,
 coalesce(nullif(s.invoice_number,''),'Sale '||left(s.id::text,8)) as details
from public.duk_sales s
where s.customer_id is not null and s.stock_transaction_id is not null
union all
select p.business_id,s.customer_id,'payment_received'::text,p.id,p.occurred_at,p.sale_id,p.amount,
 initcap(replace(p.payment_method,'_',' '))||case when p.reference<>'' then ' · '||p.reference else '' end
from public.duk_sale_payment_events p
join public.duk_sales s on s.business_id=p.business_id and s.id=p.sale_id
where s.customer_id is not null
union all
select r.business_id,s.customer_id,'payment_refund'::text,r.id,r.occurred_at,r.sale_id,r.amount,
 btrim(r.reason)||case when r.reference<>'' then ' · '||r.reference else '' end
from public.duk_sale_payment_refund_events r
join public.duk_sales s on s.business_id=r.business_id and s.id=r.sale_id
where s.customer_id is not null
union all
select e.business_id,e.customer_id,'customer_linked'::text,e.id,e.occurred_at,e.sale_id,0::numeric,
 'Customer linked to sale'
from public.duk_sale_customer_events e
union all
select e.business_id,e.previous_customer_id,'customer_unlinked'::text,e.id,e.occurred_at,e.sale_id,0::numeric,
 'Sale reassigned to another customer'
from public.duk_sale_customer_events e
where e.previous_customer_id is not null;
-- Fix payment sale_id in the projection (keep the view read-only and tenant RLS-aware).
revoke all on public.duk_customer_account_activity from anon,authenticated;
grant select on public.duk_customer_account_activity to authenticated;
comment on view public.duk_customer_account_activity is
 'Read-only customer invoice, payment, refund and assignment timeline. Uses invoker permissions and underlying tenant RLS.';
commit;
