-- Branch-only hardening: reject SQL NULL and non-array purchase-order line payloads.
begin;
create or replace function public.duk_create_purchase_order(
 p_business_id uuid,p_supplier_id uuid,p_location_id uuid,p_idempotency_key text,p_lines jsonb,
 p_expected_delivery_date date default null,p_notes text default '',p_owner_confirmed boolean default false
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,public,auth
as $fn$
declare
 v_user uuid:=auth.uid();v_hash text;v_old_hash text;v_id uuid;v_line jsonb;v_product uuid;
 v_qty numeric(14,3);v_cost numeric(14,2);v_no integer:=0;v_total numeric(14,2):=0;v_count integer;v_distinct integer;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_owner_confirmed is distinct from true then raise exception 'Explicit owner confirmation is required' using errcode='42501'; end if;
 if not exists(select 1 from public.businesses b where b.id=p_business_id and b.owner_user_id=v_user) then
  raise exception 'Business access denied' using errcode='42501';
 end if;
 if p_idempotency_key is null or length(p_idempotency_key) not between 8 and 128 then raise exception 'Invalid idempotency key' using errcode='22023'; end if;
 if p_lines is null or jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 100 then raise exception 'Purchase order requires 1 to 100 lines' using errcode='22023'; end if;
 if not exists(select 1 from public.duk_suppliers s where s.business_id=p_business_id and s.id=p_supplier_id and s.is_active) then
  raise exception 'Active supplier required' using errcode='22023';
 end if;
 if not exists(select 1 from public.duk_inventory_locations l where l.business_id=p_business_id and l.id=p_location_id and l.is_active) then
  raise exception 'Active inventory location required' using errcode='22023';
 end if;
 select count(*),count(distinct value->>'product_id') into v_count,v_distinct from jsonb_array_elements(p_lines);
 if v_count<>v_distinct then raise exception 'Duplicate product lines are not allowed' using errcode='22023'; end if;
 v_hash:=md5(jsonb_build_object('business',p_business_id,'supplier',p_supplier_id,'location',p_location_id,
  'lines',p_lines,'expected_delivery',p_expected_delivery_date,'notes',p_notes)::text);
 perform pg_advisory_xact_lock(hashtextextended(p_business_id::text||':po:'||p_idempotency_key,0));
 select id,request_hash into v_id,v_old_hash from public.duk_purchase_orders
 where business_id=p_business_id and idempotency_key=p_idempotency_key for update;
 if v_id is not null then
  if v_old_hash<>v_hash then raise exception 'Idempotency key reused with different payload' using errcode='22023'; end if;
  return jsonb_build_object('success',true,'duplicate',true,'purchase_order_id',v_id);
 end if;
 insert into public.duk_purchase_orders(business_id,supplier_id,location_id,idempotency_key,request_hash,
  expected_delivery_date,notes,created_by)
 values(p_business_id,p_supplier_id,p_location_id,p_idempotency_key,v_hash,p_expected_delivery_date,coalesce(p_notes,''),v_user)
 returning id into v_id;
 for v_line in select value from jsonb_array_elements(p_lines) order by (value->>'product_id')::uuid loop
  v_no:=v_no+1;v_product:=(v_line->>'product_id')::uuid;v_qty:=(v_line->>'quantity')::numeric;v_cost:=(v_line->>'unit_cost')::numeric;
  if v_qty is null or v_qty<=0 or v_cost is null or v_cost<0 then raise exception 'Invalid PO quantity or unit cost' using errcode='22023'; end if;
  if not exists(select 1 from public.duk_products p where p.business_id=p_business_id and p.id=v_product and p.is_active) then
   raise exception 'Product not found or inactive for this business' using errcode='22023';
  end if;
  if not exists(select 1 from public.duk_supplier_products sp where sp.business_id=p_business_id and sp.supplier_id=p_supplier_id and sp.product_id=v_product) then
   raise exception 'Supplier is not mapped to every ordered product' using errcode='22023';
  end if;
  insert into public.duk_purchase_order_items(business_id,purchase_order_id,product_id,line_no,ordered_quantity,unit_cost)
  values(p_business_id,v_id,v_product,v_no,v_qty,v_cost);
  v_total:=v_total+round(v_qty*v_cost,2);
 end loop;
 update public.duk_purchase_orders set subtotal=v_total,updated_at=now() where business_id=p_business_id and id=v_id;
 return jsonb_build_object('success',true,'duplicate',false,'purchase_order_id',v_id,'status','draft');
end;
$fn$;
revoke all on function public.duk_create_purchase_order(uuid,uuid,uuid,text,jsonb,date,text,boolean) from public,anon;
grant execute on function public.duk_create_purchase_order(uuid,uuid,uuid,text,jsonb,date,text,boolean) to authenticated,service_role;
commit;
