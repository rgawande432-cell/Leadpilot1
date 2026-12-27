-- Batch 32: support tenant-scoped customer activity filtering at scale.
-- Branch-only migration; CI applies this only to disposable PostgreSQL.
begin;
create index if not exists duk_sales_customer_activity_feed_idx
 on public.duk_sales(business_id,created_at desc)
 where customer_id is not null and stock_transaction_id is not null;
create index if not exists duk_sale_payment_events_activity_feed_idx
 on public.duk_sale_payment_events(business_id,occurred_at desc);
create index if not exists duk_sale_payment_refunds_activity_feed_idx
 on public.duk_sale_payment_refund_events(business_id,occurred_at desc);
create index if not exists duk_sale_customer_events_activity_feed_idx
 on public.duk_sale_customer_events(business_id,occurred_at desc);
commit;
