-- Batch 21 stock adjustment audit integration. Disposable PostgreSQL only.
\set ON_ERROR_STOP on
select set_config('ci.b21_business','22222222-2222-4222-8222-222222222222',false);
select set_config('ci.b21_product',gen_random_uuid()::text,false);
select set_config('ci.b21_location',gen_random_uuid()::text,false);
select set_config('ci.b21_supplier',gen_random_uuid()::text,false);
insert into public.duk_products(id,business_id,name,base_unit)
values(current_setting('ci.b21_product')::uuid,current_setting('ci.b21_business')::uuid,'CI Batch 21 adjustment product','piece');
insert into public.duk_inventory_locations(id,business_id,name)
values(current_setting('ci.b21_location')::uuid,current_setting('ci.b21_business')::uuid,'CI Batch 21 adjustment shop');
insert into public.duk_suppliers(id,business_id,name)
values(current_setting('ci.b21_supplier')::uuid,current_setting('ci.b21_business')::uuid,'CI Batch 21 supplier');
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select public.duk_post_inventory_document(
 current_setting('ci.b21_business')::uuid,'purchase',current_setting('ci.b21_location')::uuid,
 'ci-b21-adjust-seed-0001',
 jsonb_build_array(jsonb_build_object('product_id',current_setting('ci.b21_product'),'quantity',8,'unit_cost',1)),
 current_setting('ci.b21_supplier')::uuid,null,null,null,current_date,'',true
);
select public.duk_post_inventory_document(
 current_setting('ci.b21_business')::uuid,'adjustment',current_setting('ci.b21_location')::uuid,
 'ci-b21-adjust-audit-0001',
 jsonb_build_array(jsonb_build_object('product_id',current_setting('ci.b21_product'),'quantity_delta',-2)),
 null,null,'Damaged during handling',null,current_date,'',true
);
select count(*)=1 as one_adjustment_event from public.duk_stock_adjustment_events e
 join public.duk_stock_adjustments a on a.business_id=e.business_id and a.id=e.adjustment_id
 where e.business_id=current_setting('ci.b21_business')::uuid
 and a.idempotency_key='ci-b21-adjust-audit-0001'
 and e.reason='Damaged during handling'
 and e.actor_user_id='11111111-1111-4111-8111-111111111111'
 and e.event_type='stock_adjustment_posted' \gset
\if :one_adjustment_event
\else
\echo 'Batch 21 stock adjustment audit event missing or incorrect'
\quit 1
\endif
select public.duk_post_inventory_document(
 current_setting('ci.b21_business')::uuid,'adjustment',current_setting('ci.b21_location')::uuid,
 'ci-b21-adjust-audit-0001',
 jsonb_build_array(jsonb_build_object('product_id',current_setting('ci.b21_product'),'quantity_delta',-2)),
 null,null,'Damaged during handling',null,current_date,'',true
);
select count(*)=1 as duplicate_did_not_duplicate_event from public.duk_stock_adjustment_events e
 join public.duk_stock_adjustments a on a.business_id=e.business_id and a.id=e.adjustment_id
 where a.idempotency_key='ci-b21-adjust-audit-0001' \gset
\if :duplicate_did_not_duplicate_event
\else
\echo 'Duplicate adjustment created a second audit event'
\quit 1
\endif
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
select count(*)=0 as other_tenant_cannot_read from public.duk_stock_adjustment_events
 where business_id=current_setting('ci.b21_business')::uuid \gset
\if :other_tenant_cannot_read
\else
\echo 'Foreign tenant can read stock adjustment audit events'
\quit 1
\endif
do $$
begin
 begin
  insert into public.duk_stock_adjustment_events(
   business_id,adjustment_id,location_id,stock_transaction_id,reason,event_type
  ) select business_id,id,location_id,stock_transaction_id,reason,'stock_adjustment_posted'
    from public.duk_stock_adjustments where idempotency_key='ci-b21-adjust-audit-0001';
  raise exception 'authenticated user inserted forged stock adjustment audit event';
 exception when insufficient_privilege then null;
 end;
end $$;
reset role;
do $$
declare v_event uuid;
begin
 select e.id into v_event from public.duk_stock_adjustment_events e
 join public.duk_stock_adjustments a on a.business_id=e.business_id and a.id=e.adjustment_id
 where a.idempotency_key='ci-b21-adjust-audit-0001';
 begin
  update public.duk_stock_adjustment_events set reason='tampered' where id=v_event;
  raise exception 'stock adjustment audit event was editable';
 exception when sqlstate '55000' then null;
 end;
 begin
  delete from public.duk_stock_adjustment_events where id=v_event;
  raise exception 'stock adjustment audit event was deletable';
 exception when sqlstate '55000' then null;
 end;
end $$;
