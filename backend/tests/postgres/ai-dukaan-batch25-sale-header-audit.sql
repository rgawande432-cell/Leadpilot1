-- Batch 25 immutable customer-sale header snapshot integration.
-- Runs only against disposable CI PostgreSQL after Batch 24.
\\set ON_ERROR_STOP on
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select id as location_id from public.duk_inventory_locations where business_id='22222222-2222-4222-8222-222222222222' and name='CI multi-line location' \\gset
select public.duk_post_inventory_document(
 '22222222-2222-4222-8222-222222222222','sale',:'location_id','B25-SALE-0001',
 jsonb_build_array(jsonb_build_object('product_id',(select id from public.duk_products where business_id='22222222-2222-4222-8222-222222222222' and name='CI multi-line product B'),'quantity',2,'unit_price',75)),
 null,null,null,'B25-INV-0001',current_date,'Batch 25 header snapshot',true
) as sale_result \\gset
select (:'sale_result'::jsonb->>'document_id') as sale_id \\gset
select count(*)=1 as snapshot_captured from public.duk_sale_event_headers
 where business_id='22222222-2222-4222-8222-222222222222' and sale_id=:'sale_id'
 and location_id=:'location_id' and invoice_number='B25-INV-0001' and document_date=current_date and subtotal=150 \\gset
\\if :snapshot_captured
\\else
\\echo 'posted sale header snapshot missing or incorrect'
\\quit 1
\\endif
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
select count(*)=0 as other_tenant_cannot_read from public.duk_sale_event_headers
 where business_id='22222222-2222-4222-8222-222222222222' \\gset
\\if :other_tenant_cannot_read
\\else
\\echo 'foreign tenant can read sale header snapshots'
\\quit 1
\\endif
do $$
begin
 begin
  insert into public.duk_sale_event_headers(business_id,sale_id,location_id,document_date,subtotal)
  select business_id,id,location_id,current_date,1 from public.duk_sales
  where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='B25-SALE-0001';
  raise exception 'authenticated user inserted forged sale header snapshot';
 exception when insufficient_privilege then null;
 end;
end $$;
reset role;
do $$
declare v_id uuid;
begin
 select id into v_id from public.duk_sale_event_headers where business_id='22222222-2222-4222-8222-222222222222'
 and sale_id=(select id from public.duk_sales where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='B25-SALE-0001');
 begin update public.duk_sale_event_headers set subtotal=999 where id=v_id;
  raise exception 'sale header snapshot was editable';
 exception when sqlstate '55000' then null; end;
 begin delete from public.duk_sale_event_headers where id=v_id;
  raise exception 'sale header snapshot was deletable';
 exception when sqlstate '55000' then null; end;
end $$;
