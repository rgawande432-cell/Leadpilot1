-- AI Dukaan Manager application-level staff authorization.
-- Branch-only draft. Apply only in disposable PostgreSQL 17 CI until separately reviewed.
begin;

create table if not exists public.duk_staff_memberships (
 business_id uuid not null references public.businesses(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 role_key text not null check(role_key in ('manager','operator','viewer')),
 is_active boolean not null default true,
 created_by uuid not null references auth.users(id),
 updated_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 primary key(business_id,user_id),
 check(user_id <> created_by or user_id is not null)
);
create index if not exists duk_staff_memberships_user_active_idx
 on public.duk_staff_memberships(user_id,business_id) where is_active;
create table if not exists public.duk_staff_membership_events (
 event_id bigint generated always as identity primary key,
 business_id uuid not null references public.businesses(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 event_type text not null check(event_type in ('created','created_inactive','role_changed','revoked','reactivated','membership_updated')),
 old_role_key text,
 new_role_key text not null check(new_role_key in ('manager','operator','viewer')),
 old_is_active boolean,
 new_is_active boolean not null,
 actor_user_id uuid not null references auth.users(id),
 created_at timestamptz not null default now()
);
create index if not exists duk_staff_membership_events_business_created_idx
 on public.duk_staff_membership_events(business_id,created_at desc,event_id desc);
alter table public.duk_staff_membership_events enable row level security;
revoke all on public.duk_staff_membership_events from public,anon,authenticated,service_role;
create policy duk_staff_membership_events_owner_read on public.duk_staff_membership_events
 for select to authenticated using (exists(
  select 1 from public.businesses b
  where b.id=duk_staff_membership_events.business_id and b.owner_user_id=(select auth.uid())
 ));
grant select on public.duk_staff_membership_events to authenticated;

create or replace function public.duk_reject_staff_membership_event_mutation()
returns trigger language plpgsql set search_path=pg_catalog
as $fn$
begin
 raise exception 'Staff membership audit events are immutable' using errcode='55000';
end;
$fn$;
revoke all on function public.duk_reject_staff_membership_event_mutation() from public,anon,authenticated,service_role;
drop trigger if exists duk_staff_membership_events_immutable on public.duk_staff_membership_events;
create trigger duk_staff_membership_events_immutable
 before update or delete on public.duk_staff_membership_events
 for each row execute function public.duk_reject_staff_membership_event_mutation();
alter table public.duk_staff_memberships enable row level security;
revoke all on public.duk_staff_memberships from public,anon,authenticated,service_role;

create or replace function public.duk_business_has_permission(p_business_id uuid,p_permission text)
returns boolean
language plpgsql stable security definer
set search_path=pg_catalog,public,auth
as $fn$
declare v_user uuid:=auth.uid(); v_role text; v_jwt_role text;
begin
 if p_business_id is null or p_permission is null then return false; end if;
 v_jwt_role:=current_setting('request.jwt.claim.role',true);
 if v_jwt_role='service_role' then
  return exists(select 1 from public.businesses b where b.id=p_business_id);
 end if;
 if v_user is null then return false; end if;
 if exists(select 1 from public.businesses b where b.id=p_business_id and b.owner_user_id=v_user) then
  return true;
 end if;
 select m.role_key into v_role from public.duk_staff_memberships m
 where m.business_id=p_business_id and m.user_id=v_user and m.is_active;
 if v_role is null then return false; end if;
 return case v_role
  when 'manager' then p_permission in (
   'inventory_read','inventory_write','sales_read','sales_write',
   'purchasing_read','purchasing_write','collections_read')
  when 'operator' then p_permission in (
   'inventory_read','inventory_write','sales_read','sales_write')
  when 'viewer' then p_permission in (
   'inventory_read','sales_read','collections_read')
  else false end;
end;
$fn$;
revoke all on function public.duk_business_has_permission(uuid,text) from public;
grant execute on function public.duk_business_has_permission(uuid,text) to authenticated,service_role;

create or replace function public.duk_manage_staff_membership(
 p_business_id uuid,p_user_id uuid,p_role_key text,p_is_active boolean
) returns jsonb
language plpgsql security definer
set search_path=pg_catalog,public,auth
as $fn$
declare
 v_actor uuid:=auth.uid();
 v_old_role text;
 v_old_active boolean;
 v_event text;
begin
 if v_actor is null or not exists(
  select 1 from public.businesses b where b.id=p_business_id and b.owner_user_id=v_actor
 ) then raise exception 'Only the business owner can administer staff' using errcode='42501'; end if;
 if p_user_id is null or p_user_id=v_actor
  or p_role_key not in ('manager','operator','viewer') or p_is_active is null
  or not exists(select 1 from auth.users u where u.id=p_user_id) then
  raise exception 'Invalid staff membership details' using errcode='22023';
 end if;
 select m.role_key,m.is_active into v_old_role,v_old_active
 from public.duk_staff_memberships m
 where m.business_id=p_business_id and m.user_id=p_user_id for update;
 if not found then
  insert into public.duk_staff_memberships(
   business_id,user_id,role_key,is_active,created_by,updated_by
  ) values(p_business_id,p_user_id,p_role_key,p_is_active,v_actor,v_actor);
  v_event:=case when p_is_active then 'created' else 'created_inactive' end;
 else
  if v_old_role is not distinct from p_role_key and v_old_active is not distinct from p_is_active then
   return jsonb_build_object('success',true,'unchanged',true,'user_id',p_user_id,'role',p_role_key,'active',p_is_active);
  end if;
  v_event:=case
   when v_old_active and not p_is_active then 'revoked'
   when not v_old_active and p_is_active then 'reactivated'
   when v_old_role is distinct from p_role_key and v_old_active is not distinct from p_is_active then 'role_changed'
   else 'membership_updated' end;
  update public.duk_staff_memberships set
   role_key=p_role_key,is_active=p_is_active,updated_by=v_actor,updated_at=now()
  where business_id=p_business_id and user_id=p_user_id;
 end if;
 insert into public.duk_staff_membership_events(
  business_id,user_id,event_type,old_role_key,new_role_key,old_is_active,new_is_active,actor_user_id
 ) values(p_business_id,p_user_id,v_event,v_old_role,p_role_key,v_old_active,p_is_active,v_actor);
 return jsonb_build_object('success',true,'event',v_event,'user_id',p_user_id,'role',p_role_key,'active',p_is_active);
end;
$fn$;
revoke all on function public.duk_manage_staff_membership(uuid,uuid,text,boolean) from public,anon;
grant execute on function public.duk_manage_staff_membership(uuid,uuid,text,boolean) to authenticated;

-- Add permission-aware SELECT policies alongside the existing owner policies.
-- Existing owner policies remain intact; no payment/refund rows are exposed to staff.
do $policies$
declare r record; v_permission text;
begin
 for r in
  select c.relname
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  join pg_attribute a on a.attrelid=c.oid and a.attname='business_id' and not a.attisdropped
  where n.nspname='public' and c.relkind='r' and c.relname like 'duk\_%' escape '\'
 loop
  if r.relname like 'duk_sale_payment%' or r.relname like 'duk_staff_membership%' then continue; end if;
  if r.relname like 'duk_customer_collection%' or r.relname like 'duk_collection%'
     or r.relname like 'duk_customer_receivables%' then
   v_permission:='collections_read';
  elsif r.relname like 'duk_purchase%' or r.relname like 'duk_supplier%' then
   v_permission:='purchasing_read';
  elsif r.relname like 'duk_sale%' or r.relname like 'duk_customer%' then
   v_permission:='sales_read';
  else
   v_permission:='inventory_read';
  end if;
  execute format('drop policy if exists duk_staff_read on public.%I',r.relname);
  execute format('create policy duk_staff_read on public.%I for select to authenticated using (public.duk_business_has_permission(business_id,%L))',r.relname,v_permission);
 end loop;
end;
$policies$;

-- Operational master data can be maintained by the relevant staff roles.
-- DELETE remains owner-only for destructive administration.
do $writes$
declare t text; v_permission text;
begin
 foreach t in array array['duk_categories','duk_products','duk_product_barcodes','duk_inventory_locations',
  'duk_suppliers','duk_supplier_products','duk_customers']
 loop
  if to_regclass('public.'||t) is null then continue; end if;
  v_permission:=case when t in ('duk_suppliers','duk_supplier_products') then 'purchasing_write'
    when t='duk_customers' then 'sales_write' else 'inventory_write' end;
  execute format('drop policy if exists duk_staff_insert on public.%I',t);
  execute format('create policy duk_staff_insert on public.%I for insert to authenticated with check (public.duk_business_has_permission(business_id,%L))',t,v_permission);
  execute format('drop policy if exists duk_staff_update on public.%I',t);
  execute format('create policy duk_staff_update on public.%I for update to authenticated using (public.duk_business_has_permission(business_id,%L)) with check (public.duk_business_has_permission(business_id,%L))',t,v_permission,v_permission);
 end loop;
end;
$writes$;

-- Replace the original owner predicate inside each owner-facing RPC with an explicit
-- operation permission. The function bodies and their validation/idempotency logic
-- are otherwise unchanged. Fail the migration if any expected guard was not found.
do $rpc$
declare r record; v_def text; v_new text; v_permission text; v_replaced text;
begin
 for r in
  select p.oid,p.proname,pg_get_function_identity_arguments(p.oid) identity_args
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname in (
   'duk_post_stock_transaction','duk_post_inventory_document','duk_create_purchase_order',
   'duk_transition_purchase_order','duk_receive_purchase_order','duk_post_stock_transfer',
   'duk_register_expiry_lot','duk_post_stock_count','duk_acknowledge_low_stock_alert',
   'duk_record_sale_payment','duk_record_sale_payment_refund',
   'duk_assign_sale_customer','duk_record_customer_collection_followup')
 loop
  v_permission:=case r.proname
   when 'duk_post_stock_transaction' then 'inventory_write'
   when 'duk_post_inventory_document' then 'dynamic_document'
   when 'duk_create_purchase_order' then 'purchasing_write'
   when 'duk_transition_purchase_order' then 'purchasing_write'
   when 'duk_receive_purchase_order' then 'purchasing_write'
   when 'duk_post_stock_transfer' then 'inventory_write'
   when 'duk_register_expiry_lot' then 'inventory_write'
   when 'duk_post_stock_count' then 'inventory_write'
   when 'duk_acknowledge_low_stock_alert' then 'inventory_write'
   when 'duk_record_sale_payment' then 'payment_write'
   when 'duk_record_sale_payment_refund' then 'refund_write'
   when 'duk_assign_sale_customer' then 'sales_write'
   when 'duk_record_customer_collection_followup' then 'collection_promise_write'
  end;
  v_def:=pg_get_functiondef(r.oid);
  v_new:=v_def;
  if v_permission='dynamic_document' then
   v_replaced:='if p_business_id is null or not (case when p_document_type in (''purchase'',''purchase_return'') then public.duk_business_has_permission(p_business_id,''purchasing_write'') when p_document_type in (''sale'',''sale_return'') then public.duk_business_has_permission(p_business_id,''sales_write'') else public.duk_business_has_permission(p_business_id,''inventory_write'') end) then';
  else
   v_replaced:='if p_business_id is null or not public.duk_business_has_permission(p_business_id,'||quote_literal(v_permission)||') then';
  end if;
  v_new:=regexp_replace(v_new,
   'if\s+(p_business_id\s+is\s+null\s+or\s+)?not\s+exists\s*\(\s*select\s+1\s+from\s+public\.businesses\s+b\s+where\s+b\.id\s*=\s*p_business_id\s+and\s+b\.owner_user_id\s*=\s*v_user(_id)?\s*\)\s+then',
   v_replaced,'gi');
  if v_new=v_def then
   v_new:=regexp_replace(v_new,
    'if\s+v_user\s+is\s+null\s+or\s+not\s+exists\s*\(\s*select\s+1\s+from\s+public\.businesses\s+b\s+where\s+b\.id\s*=\s*p_business_id\s+and\s+b\.owner_user_id\s*=\s*v_user\s*\)\s+then',
    'if v_user is null or not public.duk_business_has_permission(p_business_id,'||quote_literal(v_permission)||') then','gi');
  end if;
  if v_new=v_def then
   raise exception 'Could not safely replace owner authorization guard in %(%).',r.proname,r.identity_args;
  end if;
  execute v_new;
 end loop;
end;
$rpc$;

commit;
