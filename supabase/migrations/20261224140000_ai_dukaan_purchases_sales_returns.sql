-- AI Dukaan Manager Batch 4: supplier, purchase, sale, return and adjustment foundation.
-- Branch-only draft. Never apply to production without separate approval and review.
begin;

create table public.duk_suppliers (
 id uuid primary key default gen_random_uuid(), business_id uuid not null references public.businesses(id) on delete cascade,
 name text not null check(length(trim(name)) between 1 and 180), phone text, email text, address text not null default '',
 gstin text, notes text not null default '', is_active boolean not null default true,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(business_id,id)
);
create table public.duk_supplier_products (
 id uuid primary key default gen_random_uuid(), business_id uuid not null references public.businesses(id) on delete cascade,
 supplier_id uuid not null, product_id uuid not null, supplier_sku text, last_cost numeric(14,2) check(last_cost is null or last_cost>=0),
 lead_time_days integer check(lead_time_days is null or lead_time_days>=0), is_preferred boolean not null default false,
 created_at timestamptz not null default now(), unique(business_id,supplier_id,product_id),
 foreign key(business_id,supplier_id) references public.duk_suppliers(business_id,id) on delete cascade,
 foreign key(business_id,product_id) references public.duk_products(business_id,id) on delete cascade
);
create table public.duk_purchases (
 id uuid primary key default gen_random_uuid(), business_id uuid not null references public.businesses(id) on delete cascade,
 supplier_id uuid not null, location_id uuid not null, idempotency_key text not null check(length(idempotency_key) between 8 and 128),
 request_hash text not null check(request_hash ~ '^[0-9a-f]{32}$'), invoice_number text, document_date date not null default current_date,
 subtotal numeric(14,2) not null default 0 check(subtotal>=0), notes text not null default '',
 stock_transaction_id uuid, created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now(),
 unique(business_id,id), unique(business_id,idempotency_key),
 foreign key(business_id,supplier_id) references public.duk_suppliers(business_id,id),
 foreign key(business_id,location_id) references public.duk_inventory_locations(business_id,id)
);
create table public.duk_purchase_items (
 id uuid primary key default gen_random_uuid(), business_id uuid not null, purchase_id uuid not null, product_id uuid not null,
 line_no integer not null check(line_no>0), quantity numeric(14,3) not null check(quantity>0),
 unit_cost numeric(14,2) not null check(unit_cost>=0), line_total numeric(14,2) generated always as(round(quantity*unit_cost,2)) stored,
 unique(business_id,purchase_id,line_no),
 foreign key(business_id,purchase_id) references public.duk_purchases(business_id,id) on delete cascade,
 foreign key(business_id,product_id) references public.duk_products(business_id,id)
);
create table public.duk_sales (
 id uuid primary key default gen_random_uuid(), business_id uuid not null references public.businesses(id) on delete cascade,
 location_id uuid not null, idempotency_key text not null check(length(idempotency_key) between 8 and 128),
 request_hash text not null check(request_hash ~ '^[0-9a-f]{32}$'), invoice_number text, document_date date not null default current_date,
 subtotal numeric(14,2) not null default 0 check(subtotal>=0), notes text not null default '',
 stock_transaction_id uuid, created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now(),
 unique(business_id,id), unique(business_id,idempotency_key),
 foreign key(business_id,location_id) references public.duk_inventory_locations(business_id,id)
);
create table public.duk_sale_items (
 id uuid primary key default gen_random_uuid(), business_id uuid not null, sale_id uuid not null, product_id uuid not null,
 line_no integer not null check(line_no>0), quantity numeric(14,3) not null check(quantity>0),
 unit_price numeric(14,2) not null check(unit_price>=0), line_total numeric(14,2) generated always as(round(quantity*unit_price,2)) stored,
 unique(business_id,sale_id,line_no),
 foreign key(business_id,sale_id) references public.duk_sales(business_id,id) on delete cascade,
 foreign key(business_id,product_id) references public.duk_products(business_id,id)
);
create table public.duk_purchase_returns (
 id uuid primary key default gen_random_uuid(), business_id uuid not null references public.businesses(id) on delete cascade,
 purchase_id uuid not null, location_id uuid not null, idempotency_key text not null check(length(idempotency_key) between 8 and 128),
 request_hash text not null check(request_hash ~ '^[0-9a-f]{32}$'), reason text not null check(length(trim(reason)) between 1 and 500),
 stock_transaction_id uuid, created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now(),
 unique(business_id,id), unique(business_id,idempotency_key),
 foreign key(business_id,purchase_id) references public.duk_purchases(business_id,id),
 foreign key(business_id,location_id) references public.duk_inventory_locations(business_id,id)
);
create table public.duk_purchase_return_items (
 id uuid primary key default gen_random_uuid(), business_id uuid not null, return_id uuid not null, product_id uuid not null,
 line_no integer not null check(line_no>0), quantity numeric(14,3) not null check(quantity>0), unit_cost numeric(14,2) not null check(unit_cost>=0),
 unique(business_id,return_id,line_no),
 foreign key(business_id,return_id) references public.duk_purchase_returns(business_id,id) on delete cascade,
 foreign key(business_id,product_id) references public.duk_products(business_id,id)
);
create table public.duk_sales_returns (
 id uuid primary key default gen_random_uuid(), business_id uuid not null references public.businesses(id) on delete cascade,
 sale_id uuid not null, location_id uuid not null, idempotency_key text not null check(length(idempotency_key) between 8 and 128),
 request_hash text not null check(request_hash ~ '^[0-9a-f]{32}$'), reason text not null check(length(trim(reason)) between 1 and 500),
 stock_transaction_id uuid, created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now(),
 unique(business_id,id), unique(business_id,idempotency_key),
 foreign key(business_id,sale_id) references public.duk_sales(business_id,id),
 foreign key(business_id,location_id) references public.duk_inventory_locations(business_id,id)
);
create table public.duk_sales_return_items (
 id uuid primary key default gen_random_uuid(), business_id uuid not null, return_id uuid not null, product_id uuid not null,
 line_no integer not null check(line_no>0), quantity numeric(14,3) not null check(quantity>0), unit_price numeric(14,2) not null check(unit_price>=0),
 unique(business_id,return_id,line_no),
 foreign key(business_id,return_id) references public.duk_sales_returns(business_id,id) on delete cascade,
 foreign key(business_id,product_id) references public.duk_products(business_id,id)
);
create table public.duk_stock_adjustments (
 id uuid primary key default gen_random_uuid(), business_id uuid not null references public.businesses(id) on delete cascade,
 location_id uuid not null, idempotency_key text not null check(length(idempotency_key) between 8 and 128),
 request_hash text not null check(request_hash ~ '^[0-9a-f]{32}$'), reason text not null check(length(trim(reason)) between 1 and 500),
 stock_transaction_id uuid, created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now(),
 unique(business_id,id), unique(business_id,idempotency_key),
 foreign key(business_id,location_id) references public.duk_inventory_locations(business_id,id)
);
create table public.duk_stock_adjustment_items (
 id uuid primary key default gen_random_uuid(), business_id uuid not null, adjustment_id uuid not null, product_id uuid not null,
 line_no integer not null check(line_no>0), quantity_delta numeric(14,3) not null check(quantity_delta<>0),
 unique(business_id,adjustment_id,line_no),
 foreign key(business_id,adjustment_id) references public.duk_stock_adjustments(business_id,id) on delete cascade,
 foreign key(business_id,product_id) references public.duk_products(business_id,id)
);

-- Enforce that every posted commercial document points to a ledger transaction in the same business.
alter table public.duk_purchases add constraint duk_purchases_stock_transaction_business_fk
 foreign key(business_id,stock_transaction_id) references public.duk_stock_transactions(business_id,id);
alter table public.duk_sales add constraint duk_sales_stock_transaction_business_fk
 foreign key(business_id,stock_transaction_id) references public.duk_stock_transactions(business_id,id);
alter table public.duk_purchase_returns add constraint duk_purchase_returns_stock_transaction_business_fk
 foreign key(business_id,stock_transaction_id) references public.duk_stock_transactions(business_id,id);
alter table public.duk_sales_returns add constraint duk_sales_returns_stock_transaction_business_fk
 foreign key(business_id,stock_transaction_id) references public.duk_stock_transactions(business_id,id);
alter table public.duk_stock_adjustments add constraint duk_stock_adjustments_stock_transaction_business_fk
 foreign key(business_id,stock_transaction_id) references public.duk_stock_transactions(business_id,id);

-- Business owners can maintain supplier master data; posted commercial/stock records are read-only to clients.
alter table public.duk_suppliers enable row level security;
alter table public.duk_supplier_products enable row level security;
do $policies$
declare t text;
begin
 foreach t in array array['duk_purchases','duk_purchase_items','duk_sales','duk_sale_items','duk_purchase_returns',
 'duk_purchase_return_items','duk_sales_returns','duk_sales_return_items','duk_stock_adjustments','duk_stock_adjustment_items'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('create policy %I on public.%I for select to authenticated using (exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=(select auth.uid())))',t||'_owner_read',t);
 end loop;
end $policies$;
create policy duk_suppliers_owner_read on public.duk_suppliers for select to authenticated
 using(exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=(select auth.uid())));
create policy duk_suppliers_owner_insert on public.duk_suppliers for insert to authenticated
 with check(exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=(select auth.uid())));
create policy duk_suppliers_owner_update on public.duk_suppliers for update to authenticated
 using(exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=(select auth.uid())))
 with check(exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=(select auth.uid())));
create policy duk_suppliers_owner_delete on public.duk_suppliers for delete to authenticated
 using(exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=(select auth.uid())));
create policy duk_supplier_products_owner_read on public.duk_supplier_products for select to authenticated
 using(exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=(select auth.uid())));
create policy duk_supplier_products_owner_insert on public.duk_supplier_products for insert to authenticated
 with check(exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=(select auth.uid()))
 and exists(select 1 from public.duk_suppliers s where s.business_id=duk_supplier_products.business_id and s.id=supplier_id)
 and exists(select 1 from public.duk_products p where p.business_id=duk_supplier_products.business_id and p.id=product_id));
create policy duk_supplier_products_owner_update on public.duk_supplier_products for update to authenticated
 using(exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=(select auth.uid())))
 with check(exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=(select auth.uid())));
create policy duk_supplier_products_owner_delete on public.duk_supplier_products for delete to authenticated
 using(exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=(select auth.uid())));

revoke all on public.duk_suppliers,public.duk_supplier_products,public.duk_purchases,public.duk_purchase_items,
 public.duk_sales,public.duk_sale_items,public.duk_purchase_returns,public.duk_purchase_return_items,
 public.duk_sales_returns,public.duk_sales_return_items,public.duk_stock_adjustments,public.duk_stock_adjustment_items from anon,authenticated;
grant select,insert,update,delete on public.duk_suppliers,public.duk_supplier_products to authenticated;
grant select on public.duk_purchases,public.duk_purchase_items,public.duk_sales,public.duk_sale_items,
 public.duk_purchase_returns,public.duk_purchase_return_items,public.duk_sales_returns,public.duk_sales_return_items,
 public.duk_stock_adjustments,public.duk_stock_adjustment_items to authenticated;
grant all on public.duk_suppliers,public.duk_supplier_products,public.duk_purchases,public.duk_purchase_items,
 public.duk_sales,public.duk_sale_items,public.duk_purchase_returns,public.duk_purchase_return_items,
 public.duk_sales_returns,public.duk_sales_return_items,public.duk_stock_adjustments,public.duk_stock_adjustment_items to service_role;

-- Atomically writes document + items + stock ledger. The Batch 3 RPC remains the sole stock balance writer.
create or replace function public.duk_post_inventory_document(
 p_business_id uuid,p_document_type text,p_location_id uuid,p_idempotency_key text,p_lines jsonb,
 p_supplier_id uuid default null,p_reference_id uuid default null,p_reason text default null,
 p_invoice_number text default null,p_document_date date default current_date,p_notes text default '',p_owner_confirmed boolean default false
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,public,auth
as $fn$
declare
 v_user uuid:=auth.uid(); v_table text; v_hash text; v_old_hash text; v_doc uuid; v_stock uuid;
 v_line jsonb; v_product uuid; v_qty numeric(14,3); v_price numeric(14,2); v_delta numeric(14,3);
 v_stock_lines jsonb:='[]'::jsonb; v_no integer:=0; v_total numeric(14,2):=0;
 v_stock_type text; v_original_qty numeric(14,3); v_returned_qty numeric(14,3); v_line_count integer; v_unique_products integer;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_owner_confirmed is distinct from true then raise exception 'Explicit owner confirmation is required' using errcode='42501'; end if;
 if not exists(select 1 from public.businesses b where b.id=p_business_id and b.owner_user_id=v_user) then raise exception 'Business access denied' using errcode='42501'; end if;
 if p_document_type is null or p_document_type not in('purchase','sale','purchase_return','sale_return','adjustment') then raise exception 'Unsupported document type' using errcode='22023'; end if;
 if p_idempotency_key is null or length(p_idempotency_key) not between 8 and 128 then raise exception 'Invalid idempotency key' using errcode='22023'; end if;
 if jsonb_typeof(p_lines)<>'array' or jsonb_array_length(p_lines) not between 1 and 100 then raise exception 'Document requires 1 to 100 lines' using errcode='22023'; end if;
 if not exists(select 1 from public.duk_inventory_locations l where l.business_id=p_business_id and l.id=p_location_id and l.is_active) then raise exception 'Invalid inventory location' using errcode='22023'; end if;
 if p_document_type='purchase' and not exists(select 1 from public.duk_suppliers s where s.business_id=p_business_id and s.id=p_supplier_id and s.is_active) then raise exception 'Active supplier required' using errcode='22023'; end if;
 select count(*),count(distinct (value->>'product_id')) into v_line_count,v_unique_products from jsonb_array_elements(p_lines);
 if v_line_count<>v_unique_products then raise exception 'Duplicate product lines are not allowed' using errcode='22023'; end if;
 if p_document_type in('purchase_return','sale_return') and p_reference_id is null then raise exception 'Original document required for return' using errcode='22023'; end if;
 if p_document_type in('purchase_return','sale_return','adjustment') and length(trim(coalesce(p_reason,''))) not between 1 and 500 then raise exception 'Reason is required' using errcode='22023'; end if;
 v_hash:=md5(jsonb_build_object('business',p_business_id,'type',p_document_type,'location',p_location_id,'supplier',p_supplier_id,
 'reference',p_reference_id,'reason',p_reason,'invoice',p_invoice_number,'date',p_document_date,'notes',p_notes,'lines',p_lines)::text);
 if p_document_type='purchase' then v_table:='duk_purchases';v_stock_type:='purchase';
 elsif p_document_type='sale' then v_table:='duk_sales';v_stock_type:='sale';
 elsif p_document_type='purchase_return' then v_table:='duk_purchase_returns';v_stock_type:='purchase_return';
 elsif p_document_type='sale_return' then v_table:='duk_sales_returns';v_stock_type:='sale_return';
 else v_table:='duk_stock_adjustments';v_stock_type:='manual_adjustment'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_business_id::text||':'||p_document_type||':'||p_idempotency_key,0));
 execute format('select id,request_hash from public.%I where business_id=$1 and idempotency_key=$2 for update',v_table)
 into v_doc,v_old_hash using p_business_id,p_idempotency_key;
 if v_doc is not null then
  if v_old_hash<>v_hash then raise exception 'Idempotency key reused with different payload' using errcode='22023'; end if;
  return jsonb_build_object('success',true,'duplicate',true,'document_id',v_doc);
 end if;
 if p_document_type='purchase' then
  insert into public.duk_purchases(business_id,supplier_id,location_id,idempotency_key,request_hash,invoice_number,document_date,notes,created_by)
  values(p_business_id,p_supplier_id,p_location_id,p_idempotency_key,v_hash,p_invoice_number,p_document_date,coalesce(p_notes,''),v_user) returning id into v_doc;
 elsif p_document_type='sale' then
  insert into public.duk_sales(business_id,location_id,idempotency_key,request_hash,invoice_number,document_date,notes,created_by)
  values(p_business_id,p_location_id,p_idempotency_key,v_hash,p_invoice_number,p_document_date,coalesce(p_notes,''),v_user) returning id into v_doc;
 elsif p_document_type='purchase_return' then
  perform 1 from public.duk_purchases where business_id=p_business_id and id=p_reference_id and location_id=p_location_id for update;
  if not found then raise exception 'Purchase reference/location mismatch' using errcode='22023'; end if;
  insert into public.duk_purchase_returns(business_id,purchase_id,location_id,idempotency_key,request_hash,reason,created_by)
  values(p_business_id,p_reference_id,p_location_id,p_idempotency_key,v_hash,p_reason,v_user) returning id into v_doc;
 elsif p_document_type='sale_return' then
  perform 1 from public.duk_sales where business_id=p_business_id and id=p_reference_id and location_id=p_location_id for update;
  if not found then raise exception 'Sale reference/location mismatch' using errcode='22023'; end if;
  insert into public.duk_sales_returns(business_id,sale_id,location_id,idempotency_key,request_hash,reason,created_by)
  values(p_business_id,p_reference_id,p_location_id,p_idempotency_key,v_hash,p_reason,v_user) returning id into v_doc;
 else
  insert into public.duk_stock_adjustments(business_id,location_id,idempotency_key,request_hash,reason,created_by)
  values(p_business_id,p_location_id,p_idempotency_key,v_hash,p_reason,v_user) returning id into v_doc;
 end if;
 for v_line in select value from jsonb_array_elements(p_lines) loop
  v_no:=v_no+1; v_product:=(v_line->>'product_id')::uuid;
  if p_document_type='adjustment' then
   v_delta:=(v_line->>'quantity_delta')::numeric;
   if v_delta is null or v_delta=0 then raise exception 'Adjustment quantity_delta must be non-zero' using errcode='22023'; end if;
   v_qty:=abs(v_delta);v_price:=0;
  else
   v_qty:=(v_line->>'quantity')::numeric;
   v_price:=coalesce((v_line->>'unit_price')::numeric,(v_line->>'unit_cost')::numeric,0);
   if v_qty is null or v_qty<=0 or v_price<0 then raise exception 'Positive quantity and non-negative price required' using errcode='22023'; end if;
   if p_document_type='purchase' or p_document_type='sale_return' then v_delta:=v_qty; else v_delta:=-v_qty; end if;
  end if;
  if not exists(select 1 from public.duk_products p where p.business_id=p_business_id and p.id=v_product and p.is_active) then raise exception 'Product not active in this business' using errcode='22023'; end if;
  if p_document_type='purchase' then
   insert into public.duk_purchase_items(business_id,purchase_id,product_id,line_no,quantity,unit_cost) values(p_business_id,v_doc,v_product,v_no,v_qty,v_price);
  elsif p_document_type='sale' then
   insert into public.duk_sale_items(business_id,sale_id,product_id,line_no,quantity,unit_price) values(p_business_id,v_doc,v_product,v_no,v_qty,v_price);
  elsif p_document_type='purchase_return' then
   select coalesce(sum(quantity),0) into v_original_qty from public.duk_purchase_items where business_id=p_business_id and purchase_id=p_reference_id and product_id=v_product;
   select coalesce(sum(i.quantity),0) into v_returned_qty from public.duk_purchase_return_items i join public.duk_purchase_returns r on r.business_id=i.business_id and r.id=i.return_id where r.business_id=p_business_id and r.purchase_id=p_reference_id and i.product_id=v_product;
   if v_original_qty=0 or v_returned_qty+v_qty>v_original_qty then raise exception 'Purchase return exceeds original purchased quantity' using errcode='23514'; end if;
   insert into public.duk_purchase_return_items(business_id,return_id,product_id,line_no,quantity,unit_cost) values(p_business_id,v_doc,v_product,v_no,v_qty,v_price);
  elsif p_document_type='sale_return' then
   select coalesce(sum(quantity),0) into v_original_qty from public.duk_sale_items where business_id=p_business_id and sale_id=p_reference_id and product_id=v_product;
   select coalesce(sum(i.quantity),0) into v_returned_qty from public.duk_sales_return_items i join public.duk_sales_returns r on r.business_id=i.business_id and r.id=i.return_id where r.business_id=p_business_id and r.sale_id=p_reference_id and i.product_id=v_product;
   if v_original_qty=0 or v_returned_qty+v_qty>v_original_qty then raise exception 'Sales return exceeds original sold quantity' using errcode='23514'; end if;
   insert into public.duk_sales_return_items(business_id,return_id,product_id,line_no,quantity,unit_price) values(p_business_id,v_doc,v_product,v_no,v_qty,v_price);
  else
   insert into public.duk_stock_adjustment_items(business_id,adjustment_id,product_id,line_no,quantity_delta) values(p_business_id,v_doc,v_product,v_no,v_delta);
  end if;
  v_stock_lines:=v_stock_lines||jsonb_build_array(jsonb_build_object('product_id',v_product,'quantity_delta',v_delta));
  v_total:=v_total+round(v_qty*v_price,2);
 end loop;
 v_stock:=(public.duk_post_stock_transaction(p_business_id,p_location_id,md5('duk-doc-stock:'||p_business_id::text||':'||p_document_type||':'||p_idempotency_key),v_stock_type,v_stock_lines)->>'transaction_id')::uuid;
 if p_document_type='purchase' then update public.duk_purchases set subtotal=v_total,stock_transaction_id=v_stock where business_id=p_business_id and id=v_doc;
 elsif p_document_type='sale' then update public.duk_sales set subtotal=v_total,stock_transaction_id=v_stock where business_id=p_business_id and id=v_doc;
 elsif p_document_type='purchase_return' then update public.duk_purchase_returns set stock_transaction_id=v_stock where business_id=p_business_id and id=v_doc;
 elsif p_document_type='sale_return' then update public.duk_sales_returns set stock_transaction_id=v_stock where business_id=p_business_id and id=v_doc;
 else update public.duk_stock_adjustments set stock_transaction_id=v_stock where business_id=p_business_id and id=v_doc; end if;
 return jsonb_build_object('success',true,'duplicate',false,'document_id',v_doc,'stock_transaction_id',v_stock,'subtotal',v_total);
end;
$fn$;
revoke all on function public.duk_post_inventory_document(uuid,text,uuid,text,jsonb,uuid,uuid,text,text,date,text,boolean) from public,anon;
grant execute on function public.duk_post_inventory_document(uuid,text,uuid,text,jsonb,uuid,uuid,text,text,date,text,boolean) to authenticated,service_role;
commit;
