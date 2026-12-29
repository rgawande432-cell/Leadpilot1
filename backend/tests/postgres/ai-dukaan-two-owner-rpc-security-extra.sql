-- Disposable PostgreSQL only. This file adds missing explicit foreign-owner RPC
-- attempts to the existing two-owner security suite. Never run against shared or
-- production databases. Owner B (3333...) targets Owner A's business (2222...).
\set ON_ERROR_STOP on
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);

do $missing_owner_rpc_isolation$
begin
  -- PO receipt: ownership must be rejected before resolving the order or its lines.
  begin
    perform public.duk_receive_purchase_order(
      '22222222-2222-4222-8222-222222222222',
      '00000000-0000-4000-8000-000000000022',
      'b-owner-receipt-foreign-001','FOREIGN-RECEIPT-001','[]'::jsonb,
      current_date,'foreign owner test',true
    );
    raise exception 'Owner B received Owner A purchase order';
  exception when insufficient_privilege then null;
  end;

  -- Stock transfer: ownership must be rejected before source/destination lookup.
  begin
    perform public.duk_post_stock_transfer(
      '22222222-2222-4222-8222-222222222222',
      '00000000-0000-4000-8000-000000000011',
      '00000000-0000-4000-8000-000000000012',
      'b-owner-transfer-foreign-001','[]'::jsonb,true
    );
    raise exception 'Owner B posted a stock transfer for Owner A';
  exception when insufficient_privilege then null;
  end;

  -- Expiry-lot registration: a foreign owner must not create or replay a lot.
  begin
    perform public.duk_register_expiry_lot(
      '22222222-2222-4222-8222-222222222222',
      '00000000-0000-4000-8000-000000000013',
      '00000000-0000-4000-8000-000000000014',
      'B-FOREIGN-LOT-001',1::numeric,current_date + 30,'foreign owner test'
    );
    raise exception 'Owner B registered an expiry lot for Owner A';
  exception when insufficient_privilege then null;
  end;

  -- Physical count: a foreign owner must not adjust Owner A's balance.
  begin
    perform public.duk_post_stock_count(
      '22222222-2222-4222-8222-222222222222',
      '00000000-0000-4000-8000-000000000015',
      '00000000-0000-4000-8000-000000000016',
      0::numeric,0::numeric,'b-owner-count-foreign-001',true
    );
    raise exception 'Owner B posted a stock count for Owner A';
  exception when insufficient_privilege then null;
  end;

  -- Low-stock acknowledgement: foreign owner cannot acknowledge another shop's alert.
  begin
    perform public.duk_acknowledge_low_stock_alert(
      '22222222-2222-4222-8222-222222222222',
      '00000000-0000-4000-8000-000000000017',
      '00000000-0000-4000-8000-000000000018',
      'foreign owner test'
    );
    raise exception 'Owner B acknowledged a low-stock alert for Owner A';
  exception when insufficient_privilege then null;
  end;

  -- Refund: ownership must be checked before payment lookup or ledger mutation.
  begin
    perform public.duk_record_sale_payment_refund(
      '22222222-2222-4222-8222-222222222222',
      '00000000-0000-4000-8000-000000000019',
      1::numeric,'foreign owner test','b-owner-refund-foreign-001','',true
    );
    raise exception 'Owner B recorded a refund for Owner A';
  exception when insufficient_privilege then null;
  end;

  -- Sale/customer assignment: foreign owner cannot link their customer to Owner A's sale.
  begin
    perform public.duk_assign_sale_customer(
      '22222222-2222-4222-8222-222222222222',
      '00000000-0000-4000-8000-000000000020',
      '00000000-0000-4000-8000-000000000021',
      'b-owner-sale-customer-foreign-001',true
    );
    raise exception 'Owner B assigned a customer to Owner A sale';
  exception when insufficient_privilege then null;
  end;
end;
$missing_owner_rpc_isolation$;

reset role;
