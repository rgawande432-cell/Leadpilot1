-- Disposable PostgreSQL only. Exercises barcode CRUD audit, normalization and tenant isolation.
\set ON_ERROR_STOP on
set role service_role;
insert into public.duk_products(business_id,name,base_unit)
values ('22222222-2222-4222-8222-222222222222','CI barcode audit product one','each')
returning id as product_id \gset
insert into public.duk_products(business_id,name,base_unit)
values ('44444444-4444-4444-8444-444444444444','CI barcode audit product two','each')
returning id as other_product_id \gset
select set_config('ci.other_product_id', :'other_product_id', false);
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);

select id as product_id from public.duk_products
where business_id='22222222-2222-4222-8222-222222222222' and is_active
order by created_at limit 1 \gset

-- Insert, update and delete each create an immutable audit event.
insert into public.duk_product_barcodes(business_id,product_id,barcode,barcode_type)
values ('22222222-2222-4222-8222-222222222222', :'product_id', 'CI-BARCODE-01', 'code128')
returning id as barcode_id \gset

select (select barcode_normalized='ci-barcode-01' from public.duk_product_barcodes where id=:'barcode_id')::text as normalized_insert_ok \gset
\if :normalized_insert_ok
\else
\echo 'normalized barcode generated column missing or incorrect after insert'
\quit 1
\endif

select (select count(*)=1 from public.duk_product_barcode_audit
 where business_id='22222222-2222-4222-8222-222222222222'
 and barcode_id=:'barcode_id' and action='insert')::text as insert_audit_ok \gset
\if :insert_audit_ok
\else
\echo 'barcode insert audit event missing'
\quit 1
\endif

update public.duk_product_barcodes
set barcode='CI-BARCODE-02', barcode_type='qr'
where business_id='22222222-2222-4222-8222-222222222222' and id=:'barcode_id';

select (select count(*)=2 from public.duk_product_barcode_audit
 where business_id='22222222-2222-4222-8222-222222222222'
 and barcode_id=:'barcode_id')::text as update_audit_ok \gset
\if :update_audit_ok
\else
\echo 'barcode update audit event missing'
\quit 1
\endif

-- The normalized unique index rejects case-only duplicates for the same shop.
do $$
begin
  begin
    insert into public.duk_product_barcodes(business_id,product_id,barcode)
    select '22222222-2222-4222-8222-222222222222', id, 'ci-barcode-02'
    from public.duk_products
    where business_id='22222222-2222-4222-8222-222222222222' and is_active
    order by created_at limit 1;
    raise exception 'case-insensitive duplicate barcode was accepted';
  exception when unique_violation then
    null;
  end;
end $$;

-- Same normalized code is valid for a different business, but remains invisible to owner one.
reset role;
set role service_role;
insert into public.duk_product_barcodes(business_id,product_id,barcode,barcode_type)
select '44444444-4444-4444-8444-444444444444', p.id, 'ci-barcode-02', 'qr'
from public.duk_products p
where p.business_id='44444444-4444-4444-8444-444444444444' and p.is_active
order by p.created_at limit 1
on conflict do nothing;

reset role;
set role authenticated;
select (select count(*)=0 from public.duk_product_barcodes
 where business_id='44444444-4444-4444-8444-444444444444')::text as tenant_read_isolated \gset
\if :tenant_read_isolated
\else
\echo 'barcode mapping from another business leaked through RLS'
\quit 1
\endif

-- Owner cannot insert a mapping for another business.
do $$
begin
  begin
    insert into public.duk_product_barcodes(business_id,product_id,barcode)
    values ('44444444-4444-4444-8444-444444444444', current_setting('ci.other_product_id')::uuid, 'CI-CROSS-TENANT');
    raise exception 'cross-tenant barcode insert unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;
end $$;

delete from public.duk_product_barcodes
where business_id='22222222-2222-4222-8222-222222222222' and id=:'barcode_id';

select (select count(*)=3 from public.duk_product_barcode_audit
 where business_id='22222222-2222-4222-8222-222222222222'
 and barcode_id=:'barcode_id')::text as delete_audit_ok \gset
\if :delete_audit_ok
\else
\echo 'barcode delete audit event missing'
\quit 1
\endif

-- Audit rows remain immutable even to the privileged database role.
reset role;
set role service_role;
do $barcode_audit_test$
begin
  begin
    update public.duk_product_barcode_audit
    set action='update'
    where id=(select id from public.duk_product_barcode_audit
      where business_id='22222222-2222-4222-8222-222222222222' limit 1);
    raise exception 'barcode audit history was mutable';
  exception when sqlstate '55000' then
    null;
  end;
end $barcode_audit_test$;
