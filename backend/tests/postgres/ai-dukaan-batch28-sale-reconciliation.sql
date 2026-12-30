-- Batch 28 complete reconciliation view integration; disposable PostgreSQL only.
\set ON_ERROR_STOP on
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
do $$
declare v_summary record; v_sales numeric(14,2); v_returns numeric(14,2); v_net_sales numeric(14,2); v_payments numeric(14,2); v_refunds numeric(14,2);
begin
 select * into v_summary from public.duk_sale_reconciliation_summary where business_id='22222222-2222-4222-8222-222222222222';
 if not found then raise exception 'owner cannot read reconciliation summary'; end if;
 select coalesce(sum(subtotal),0) into v_sales from public.duk_sale_event_headers where business_id='22222222-2222-4222-8222-222222222222';
 select coalesce(sum(i.quantity*i.unit_price),0) into v_returns
 from public.duk_sales_returns r join public.duk_sales_return_items i
 on i.business_id=r.business_id and i.return_id=r.id
 where r.business_id='22222222-2222-4222-8222-222222222222';
 v_net_sales:=greatest(v_sales-v_returns,0);
 select coalesce(sum(amount),0) into v_payments from public.duk_sale_payment_events where business_id='22222222-2222-4222-8222-222222222222';
 select coalesce(sum(amount),0) into v_refunds from public.duk_sale_payment_refund_events where business_id='22222222-2222-4222-8222-222222222222';
 if v_summary.sale_amount<>v_sales then raise exception 'sale amount total mismatch'; end if;
 if v_summary.payments_received<>v_payments then raise exception 'payment total mismatch'; end if;
 if v_summary.refunds_total<>v_refunds then raise exception 'refund total mismatch'; end if;
 if v_summary.sales_returns_total<>v_returns then raise exception 'sales return total mismatch'; end if;
 if v_summary.net_sales<>v_net_sales then raise exception 'net sales total mismatch'; end if;
 if v_summary.net_received<>v_payments-v_refunds then raise exception 'net received total mismatch'; end if;
 if v_summary.outstanding_balance<>greatest(v_net_sales-v_payments+v_refunds,0) then raise exception 'outstanding balance mismatch'; end if;
 if v_summary.customer_credit<>greatest(v_payments-v_refunds-v_net_sales,0) then raise exception 'customer credit mismatch'; end if;
end $$;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
do $$
begin
 if exists(select 1 from public.duk_sale_reconciliation_summary where business_id='22222222-2222-4222-8222-222222222222') then
  raise exception 'foreign tenant can read reconciliation summary';
 end if;
end $$;
reset role;
do $$
begin
 if (select is_updatable from information_schema.views where table_schema='public' and table_name='duk_sale_reconciliation_summary') <> 'NO' then
  raise exception 'reconciliation summary view must remain read-only';
 end if;
end $$;
