-- Adversarial owner-isolation checks using the two real tenants seeded by bootstrap.sql.
-- Disposable PostgreSQL only. Each call intentionally targets Owner A's business as Owner B.
\\set ON_ERROR_STOP on
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);

do $test$
begin
  -- Core stock posting must reject a foreign business before validating location or products.
  begin
    perform public.duk_post_stock_transaction(
      '22222222-2222-4222-8222-222222222222',
      '00000000-0000-4000-8000-000000000001',
      'b-owner-stock-001','purchase','[]'::jsonb
    );
    raise exception 'Owner B posted stock to Owner A business';
  exception when sqlstate '42501' then null;
  end;

  -- PO creation must reject foreign business before supplier/location/product lookups.
  begin
    perform public.duk_create_purchase_order(
      '22222222-2222-4222-8222-222222222222',
      '00000000-0000-4000-8000-000000000002',
      '00000000-0000-4000-8000-000000000003',
      'b-owner-po-create-001','[]'::jsonb,null,'foreign tenant attempt',true
    );
    raise exception 'Owner B created a PO for Owner A business';
  exception when sqlstate '42501' then null;
  end;

  -- PO transition must reject foreign business before resolving the PO identifier.
  begin
    perform public.duk_transition_purchase_order(
      '22222222-2222-4222-8222-222222222222',
      '00000000-0000-4000-8000-000000000004','cancel',true
    );
    raise exception 'Owner B transitioned a PO in Owner A business';
  exception when sqlstate '42501' then null;
  end;

  -- Payment RPC must reject foreign business before sale lookup or ledger insertion.
  begin
    perform public.duk_record_sale_payment(
      '22222222-2222-4222-8222-222222222222',
      '00000000-0000-4000-8000-000000000005',
      1,'cash','b-owner-payment-001','foreign tenant attempt',true
    );
    raise exception 'Owner B recorded payment for Owner A business';
  exception when sqlstate '42501' then null;
  end;

  -- Collection follow-up RPC must reject foreign business before invoice lookup.
  begin
    perform public.duk_record_customer_collection_followup(
      '22222222-2222-4222-8222-222222222222',
      '00000000-0000-4000-8000-000000000006',
      current_date,1,'foreign tenant attempt','b-owner-followup-001',true
    );
    raise exception 'Owner B recorded collection follow-up for Owner A business';
  exception when sqlstate '42501' then null;
  end;
end;
$test$;

reset role;
