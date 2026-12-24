#!/usr/bin/env bash
set -euo pipefail
: "${DATABASE_URL:?DATABASE_URL is required}"
# The same idempotent sale replay must preserve exactly one immutable line snapshot.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
select public.duk_post_inventory_document(
 '22222222-2222-4222-8222-222222222222','sale',
 (select id from public.duk_inventory_locations where business_id='22222222-2222-4222-8222-222222222222' and name='CI shop'),
 'B24-SALE-0001',
 jsonb_build_array(jsonb_build_object(
  'product_id',(select id from public.duk_products where business_id='22222222-2222-4222-8222-222222222222' and name='CI cement bag'),
  'quantity',2,'unit_price',125)),
 null,null,null,'B24-SALE-INV',current_date,'Batch 24 sale snapshot',true);
do $$
begin
 if (select count(*) from public.duk_sale_event_items where business_id='22222222-2222-4222-8222-222222222222'
  and sale_id=(select id from public.duk_sales where business_id='22222222-2222-4222-8222-222222222222' and idempotency_key='B24-SALE-0001')) <> 1 then
  raise exception 'idempotent replay changed sale snapshot cardinality';
 end if;
end $$;
SQL
