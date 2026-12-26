-- AI Dukaan Manager Batch 8 completion: owner-confirmed PO receiving.
-- Branch-only migration. Never apply to hosted/production databases without separate approval.
begin;

create unique index duk_purchase_order_items_business_order_id_uq
 on public.duk_purchase_order_items(business_id,purchase_order_id,id);

create table public.duk_purchase_order_receipts (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 purchase_order_id uuid not null,
 purchase_id uuid,
 idempotency_key text not null check(length(idempotency_key) between 8 and 128),
 request_hash text not null check(request_hash ~ '^[0-9a-f]{32}$'),
 supplier_invoice_reference text not null check(length(trim(supplier_invoice_reference)) between 1 and 120),
 received_at timestamptz not null default now(),
 received_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 unique(business_id,id),
 unique(business_id,idempotency_key),
 foreign key(business_id,purchase_order_id)
  references public.duk_purchase_orders(business_id,id),
 foreign key(business_id,purchase_id)
  references public.duk_purchases(business_id,id)
);
create index duk_po_receipts_order_received_idx
 on public.duk_purchase_order_receipts(business_id,purchase_order_id,received_at desc);

create table public.duk_purchase_order_receipt_items (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null,
 receipt_id uuid not null,
 purchase_order_id uuid not null,
 purchase_order_item_id uuid not null,
 product_id uuid not null,
 purchase_item_id uuid not null,
 quantity_received numeric(14,3) not null check(quantity_received>0),
 unit_cost numeric(14,2) not null check(unit_cost>=0),
 unique(business_id,receipt_id,purchase_order_item_id),
 foreign key(business_id,receipt_id)
  references public.duk_purchase_order_receipts(business_id,id) on delete cascade,
 foreign key(business_id,purchase_order_id,purchase_order_item_id)
  references public.duk_purchase_order_items(business_id,purchase_order_id,id),
 foreign key(business_id,product_id)
  references public.duk_products(business_id,id),
 foreign key(purchase_item_id)
  references public.duk_purchase_items(id)
);
create index duk_po_receipt_items_order_line_idx
 on public.duk_purchase_order_receipt_items(business_id,purchase_order_id,purchase_order_item_id);

alter table public.duk_purchase_order_receipts enable row level security;
alter table public.duk_purchase_order_receipt_items enable row level security;
create policy duk_po_receipts_owner_read on public.duk_purchase_order_receipts
 for select to authenticated using(exists(
  select 1 from public.businesses b where b.id=duk_purchase_order_receipts.business_id
   and b.owner_user_id=(select auth.uid())
 ));
create policy duk_po_receipt_items_owner_read on public.duk_purchase_order_receipt_items
 for select to authenticated using(exists(
  select 1 from public.businesses b where b.id=duk_purchase_order_receipt_items.business_id
   and b.owner_user_id=(select auth.uid())
 ));
revoke all on public.duk_purchase_order_receipts,public.duk_purchase_order_receipt_items from anon,authenticated;
grant select on public.duk_purchase_order_receipts,public.duk_purchase_order_receipt_items to authenticated;
grant all on public.duk_purchase_order_receipts,public.duk_purchase_order_receipt_items to service_role;

create or replace view public.duk_supplier_tracking
with (security_invoker=true) as
select s.business_id,s.id as supplier_id,s.name as supplier_name,s.phone,s.email,s.is_active,
 coalesce(p.purchase_count,0) as posted_purchase_count,
 coalesce(p.total_purchased,0)::numeric(14,2) as total_purchased,
 p.last_purchase_at,
 coalesce(o.open_order_count,0) as open_order_count,
 coalesce(o.open_order_value,0)::numeric(14,2) as open_order_value,
 o.next_expected_delivery,
 coalesce(o.partially_received_order_count,0) as partially_received_order_count,
 coalesce(o.received_order_count,0) as received_order_count,
 r.last_received_at
from public.duk_suppliers s
left join lateral (
 select count(*) as purchase_count,sum(x.subtotal) as total_purchased,max(x.created_at) as last_purchase_at
 from public.duk_purchases x where x.business_id=s.business_id and x.supplier_id=s.id
) p on true
left join lateral (
 select count(*) filter(where x.status in('approved','sent','partially_received')) as open_order_count,
  sum(greatest(0,x.subtotal-coalesce(received.received_value,0))) filter(where x.status in('approved','sent','partially_received')) as open_order_value,
  count(*) filter(where x.status='partially_received') as partially_received_order_count,
  count(*) filter(where x.status='received') as received_order_count,
  min(x.expected_delivery_date) filter(where x.status in('approved','sent','partially_received')) as next_expected_delivery
 from public.duk_purchase_orders x
 left join lateral (
  select sum(i.received_quantity*i.unit_cost) as received_value
  from public.duk_purchase_order_items i
  where i.business_id=x.business_id and i.purchase_order_id=x.id
 ) received on true
 where x.business_id=s.business_id and x.supplier_id=s.id
) o on true
left join lateral (
 select max(x.received_at) as last_received_at
 from public.duk_purchase_order_receipts x
 join public.duk_purchase_orders po on po.business_id=x.business_id and po.id=x.purchase_order_id
 where x.business_id=s.business_id and po.supplier_id=s.id
) r on true;

create or replace function public.duk_receive_purchase_order(
 p_business_id uuid,
 p_purchase_order_id uuid,
 p_idempotency_key text,
 p_supplier_invoice_reference text,
 p_lines jsonb,
 p_document_date date default current_date,
 p_notes text default '',
 p_owner_confirmed boolean default false
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,public,auth
as $fn$
declare
 v_user uuid:=auth.uid();
 v_po public.duk_purchase_orders%rowtype;
 v_receipt uuid;
 v_old_hash text;
 v_hash text;
 v_purchase jsonb;
 v_purchase_id uuid;
 v_line jsonb;
 v_item public.duk_purchase_order_items%rowtype;
 v_count integer;
 v_distinct integer;
 v_lines jsonb:='[]'::jsonb;
 v_received_total integer:=0;
 v_remaining numeric(14,3);
 v_status text;
 v_lot_code text;
 v_expires_on date;
 v_purchase_item_id uuid;
 v_expiry_tracked boolean;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_owner_confirmed is distinct from true then
  raise exception 'Explicit owner confirmation is required' using errcode='42501';
 end if;
 if not exists(select 1 from public.businesses b where b.id=p_business_id and b.owner_user_id=v_user) then
  raise exception 'Business access denied' using errcode='42501';
 end if;
 if p_idempotency_key is null or length(p_idempotency_key) not between 8 and 128 then
  raise exception 'Invalid receipt idempotency key' using errcode='22023';
 end if;
 if p_supplier_invoice_reference is null or length(trim(p_supplier_invoice_reference)) not between 1 and 120 then
  raise exception 'Supplier invoice reference is required (1-120 characters)' using errcode='22023';
 end if;
 if jsonb_typeof(p_lines)<>'array' or jsonb_array_length(p_lines) not between 1 and 100 then
  raise exception 'Receipt requires 1 to 100 lines' using errcode='22023';
 end if;

 v_hash:=md5(jsonb_build_object('business',p_business_id,'po',p_purchase_order_id,
  'invoice',trim(p_supplier_invoice_reference),'lines',p_lines,'date',p_document_date,'notes',p_notes)::text);
 perform pg_advisory_xact_lock(hashtextextended(p_business_id::text||':po-receipt:'||p_idempotency_key,0));
 select id,request_hash into v_receipt,v_old_hash
 from public.duk_purchase_order_receipts
 where business_id=p_business_id and idempotency_key=p_idempotency_key for update;
 if v_receipt is not null then
  if v_old_hash<>v_hash then raise exception 'Receipt idempotency key reused with different payload' using errcode='22023'; end if;
  return jsonb_build_object('success',true,'duplicate',true,'receipt_id',v_receipt);
 end if;

 select * into v_po from public.duk_purchase_orders
 where business_id=p_business_id and id=p_purchase_order_id for update;
 if not found then raise exception 'Purchase order not found' using errcode='P0002'; end if;
 if v_po.status not in('sent','partially_received') then
  raise exception 'Only sent or partially received purchase orders can be received' using errcode='22023';
 end if;

 select count(*),count(distinct value->>'purchase_order_item_id')
 into v_count,v_distinct from jsonb_array_elements(p_lines);
 if v_count<>v_distinct then raise exception 'Duplicate PO receipt lines are not allowed' using errcode='22023'; end if;

 -- Validate and lock PO lines in deterministic order. The parent PO lock serializes all receipts for this order.
 for v_line in
  select value from jsonb_array_elements(p_lines)
  order by (value->>'purchase_order_item_id')::uuid
 loop
  if coalesce(v_line->>'quantity_received','') !~ '^[0-9]+(\.[0-9]{1,3})?$' then
   raise exception 'Receipt quantity must be a positive decimal with at most 3 places' using errcode='22023';
  end if;
  select * into v_item from public.duk_purchase_order_items
   where business_id=p_business_id and purchase_order_id=p_purchase_order_id
    and id=(v_line->>'purchase_order_item_id')::uuid for update;
  if not found then raise exception 'PO line not found in this business/order' using errcode='22023'; end if;
  v_remaining:=v_item.ordered_quantity-v_item.received_quantity;
  if (v_line->>'quantity_received')::numeric<=0 then raise exception 'Receipt quantity must be positive' using errcode='22023'; end if;
  if (v_line->>'quantity_received')::numeric>v_remaining then
   raise exception 'Over-receipt rejected: quantity exceeds remaining ordered quantity' using errcode='23514';
  end if;
  v_lot_code:=nullif(trim(coalesce(v_line->>'lot_code','')),'');
  if (v_lot_code is null) <> (nullif(trim(coalesce(v_line->>'expires_on','')),'') is null) then
   raise exception 'Expiry-tracked receipt lines require both lot_code and expires_on' using errcode='22023';
  end if;
  select exists(select 1 from public.duk_expiry_lots x
   where x.business_id=p_business_id and x.product_id=v_item.product_id and x.location_id=v_po.location_id)
   into v_expiry_tracked;
  if v_expiry_tracked and v_lot_code is null then
   raise exception 'This product is expiry-tracked at this location; lot code and expiry date are required' using errcode='22023';
  end if;
  if v_lot_code is not null then
   if length(v_lot_code)>120 or coalesce(v_line->>'expires_on','') !~ '^\\d{4}-\\d{2}-\\d{2}
 end loop;

 insert into public.duk_purchase_order_receipts(
  business_id,purchase_order_id,purchase_id,idempotency_key,request_hash,
  supplier_invoice_reference,received_by
 ) values(p_business_id,p_purchase_order_id,null,p_idempotency_key,v_hash,
  trim(p_supplier_invoice_reference),v_user)
 returning id into v_receipt;

 -- The existing commercial posting RPC is the only path to the stock ledger/balance.
 v_purchase:=public.duk_post_inventory_document(
  p_business_id,'purchase',v_po.location_id,'po-rec-'||md5(p_idempotency_key),v_lines,
  v_po.supplier_id,null,null,trim(p_supplier_invoice_reference),p_document_date,
  coalesce(p_notes,'')||' [PO '||p_purchase_order_id::text||']',true
 );
 v_purchase_id:=(v_purchase->>'document_id')::uuid;
 if v_purchase_id is null then raise exception 'Purchase inventory posting did not return a document id' using errcode='P0001'; end if;
 update public.duk_purchase_order_receipts set purchase_id=v_purchase_id
  where business_id=p_business_id and id=v_receipt;

 for v_line in select value from jsonb_array_elements(p_lines) loop
  select * into v_item from public.duk_purchase_order_items
   where business_id=p_business_id and purchase_order_id=p_purchase_order_id
    and id=(v_line->>'purchase_order_item_id')::uuid for update;
  update public.duk_purchase_order_items
   set received_quantity=received_quantity+(v_line->>'quantity_received')::numeric
   where business_id=p_business_id and purchase_order_id=p_purchase_order_id and id=v_item.id;
  insert into public.duk_purchase_order_receipt_items(
   business_id,receipt_id,purchase_order_id,purchase_order_item_id,product_id,purchase_item_id,quantity_received,unit_cost
  )
  select p_business_id,v_receipt,p_purchase_order_id,v_item.id,v_item.product_id,pi.id,
   (v_line->>'quantity_received')::numeric,v_item.unit_cost
  from public.duk_purchase_items pi
  where pi.business_id=p_business_id and pi.purchase_id=v_purchase_id and pi.product_id=v_item.product_id
  returning purchase_item_id into v_purchase_item_id;
  v_lot_code:=nullif(trim(coalesce(v_line->>'lot_code','')),'');
  if v_lot_code is not null then
   v_expires_on:=(v_line->>'expires_on')::date;
   insert into public.duk_expiry_lots(
    business_id,product_id,location_id,purchase_id,purchase_item_id,lot_code,
    received_quantity,remaining_quantity,expires_on,notes,created_by
   ) values (
    p_business_id,v_item.product_id,v_po.location_id,v_purchase_id,v_purchase_item_id,v_lot_code,
    (v_line->>'quantity_received')::numeric,(v_line->>'quantity_received')::numeric,
    v_expires_on,coalesce(p_notes,'')||' [PO receipt '||v_receipt::text||']',v_user
   );
  end if;
 end loop;

 if exists(select 1 from public.duk_purchase_order_items
  where business_id=p_business_id and purchase_order_id=p_purchase_order_id
   and received_quantity<ordered_quantity) then
  if exists(select 1 from public.duk_purchase_order_items
   where business_id=p_business_id and purchase_order_id=p_purchase_order_id and received_quantity>0) then
   v_status:='partially_received';
  else
   v_status:=v_po.status;
  end if;
 else
  v_status:='received';
 end if;
 update public.duk_purchase_orders set status=v_status,
  received_at=case when v_status='received' then now() else received_at end,updated_at=now()
 where business_id=p_business_id and id=p_purchase_order_id;

 return jsonb_build_object('success',true,'duplicate',false,'receipt_id',v_receipt,
  'purchase_id',v_purchase_id,'status',v_status,'lines_received',v_received_total,
  'stock_transaction_id',v_purchase->>'stock_transaction_id');
end;
$fn$;

revoke all on function public.duk_receive_purchase_order(uuid,uuid,text,text,jsonb,date,text,boolean) from public,anon;
grant execute on function public.duk_receive_purchase_order(uuid,uuid,text,text,jsonb,date,text,boolean) to authenticated,service_role;

commit;
 then
    raise exception 'Invalid expiry lot details' using errcode='22023';
   end if;
   v_expires_on:=(v_line->>'expires_on')::date;
   if v_expires_on<current_date then raise exception 'Cannot receive an already expired lot' using errcode='22023'; end if;
   if exists(select 1 from public.duk_expiry_lots x
    where x.business_id=p_business_id and x.product_id=v_item.product_id
     and x.location_id=v_po.location_id and x.lot_code=v_lot_code) then
    raise exception 'Lot code already exists for this product and location; use a unique supplier lot code' using errcode='23505';
   end if;
  end if;
  v_lines:=v_lines||jsonb_build_array(jsonb_build_object(
   'product_id',v_item.product_id,'quantity',(v_line->>'quantity_received')::numeric,'unit_cost',v_item.unit_cost
  ));
  v_received_total:=v_received_total+1;
 end loop;

 insert into public.duk_purchase_order_receipts(
  business_id,purchase_order_id,purchase_id,idempotency_key,request_hash,
  supplier_invoice_reference,received_by
 ) values(p_business_id,p_purchase_order_id,null,p_idempotency_key,v_hash,
  trim(p_supplier_invoice_reference),v_user)
 returning id into v_receipt;

 -- The existing commercial posting RPC is the only path to the stock ledger/balance.
 v_purchase:=public.duk_post_inventory_document(
  p_business_id,'purchase',v_po.location_id,'po-rec-'||md5(p_idempotency_key),v_lines,
  v_po.supplier_id,null,null,trim(p_supplier_invoice_reference),p_document_date,
  coalesce(p_notes,'')||' [PO '||p_purchase_order_id::text||']',true
 );
 v_purchase_id:=(v_purchase->>'document_id')::uuid;
 if v_purchase_id is null then raise exception 'Purchase inventory posting did not return a document id' using errcode='P0001'; end if;
 update public.duk_purchase_order_receipts set purchase_id=v_purchase_id
  where business_id=p_business_id and id=v_receipt;

 for v_line in select value from jsonb_array_elements(p_lines) loop
  select * into v_item from public.duk_purchase_order_items
   where business_id=p_business_id and purchase_order_id=p_purchase_order_id
    and id=(v_line->>'purchase_order_item_id')::uuid for update;
  update public.duk_purchase_order_items
   set received_quantity=received_quantity+(v_line->>'quantity_received')::numeric
   where business_id=p_business_id and purchase_order_id=p_purchase_order_id and id=v_item.id;
  insert into public.duk_purchase_order_receipt_items(
   business_id,receipt_id,purchase_order_id,purchase_order_item_id,product_id,purchase_item_id,quantity_received,unit_cost
  )
  select p_business_id,v_receipt,p_purchase_order_id,v_item.id,v_item.product_id,pi.id,
   (v_line->>'quantity_received')::numeric,v_item.unit_cost
  from public.duk_purchase_items pi
  where pi.business_id=p_business_id and pi.purchase_id=v_purchase_id and pi.product_id=v_item.product_id;
 end loop;

 if exists(select 1 from public.duk_purchase_order_items
  where business_id=p_business_id and purchase_order_id=p_purchase_order_id
   and received_quantity<ordered_quantity) then
  if exists(select 1 from public.duk_purchase_order_items
   where business_id=p_business_id and purchase_order_id=p_purchase_order_id and received_quantity>0) then
   v_status:='partially_received';
  else
   v_status:=v_po.status;
  end if;
 else
  v_status:='received';
 end if;
 update public.duk_purchase_orders set status=v_status,
  received_at=case when v_status='received' then now() else received_at end,updated_at=now()
 where business_id=p_business_id and id=p_purchase_order_id;

 return jsonb_build_object('success',true,'duplicate',false,'receipt_id',v_receipt,
  'purchase_id',v_purchase_id,'status',v_status,'lines_received',v_received_total,
  'stock_transaction_id',v_purchase->>'stock_transaction_id');
end;
$fn$;

revoke all on function public.duk_receive_purchase_order(uuid,uuid,text,text,jsonb,date,text,boolean) from public,anon;
grant execute on function public.duk_receive_purchase_order(uuid,uuid,text,text,jsonb,date,text,boolean) to authenticated,service_role;

commit;
