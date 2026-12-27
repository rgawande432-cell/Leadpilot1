-- Reject SQL NULL and non-array commercial inventory document lines.
begin;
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
 if p_lines is null or jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 100 then raise exception 'Document requires 1 to 100 lines' using errcode='22023'; end if;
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
