-- Batch 22: owner acknowledgement of low-stock alert snapshots.
-- CI-only migration draft; do not apply to production without separate approval.
begin;

create table public.duk_low_stock_acknowledgements (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null,
 product_id uuid not null,
 location_id uuid not null,
 available_quantity numeric(14,3) not null check(available_quantity>=0),
 alert_threshold numeric(14,3) not null check(alert_threshold>=0),
 note text not null default '' check(length(note)<=500),
 acknowledged_by uuid references auth.users(id) on delete set null,
 acknowledged_at timestamptz not null default now(),
 unique(business_id,product_id,location_id,available_quantity,alert_threshold),
 foreign key(business_id,product_id) references public.duk_products(business_id,id),
 foreign key(business_id,location_id) references public.duk_inventory_locations(business_id,id)
);
create index duk_low_stock_ack_business_time_idx
 on public.duk_low_stock_acknowledgements(business_id,acknowledged_at desc);

alter table public.duk_low_stock_acknowledgements enable row level security;
create policy duk_low_stock_ack_owner_read on public.duk_low_stock_acknowledgements
 for select to authenticated using(exists(
  select 1 from public.businesses b where b.id=duk_low_stock_acknowledgements.business_id
   and b.owner_user_id=(select auth.uid())
 ));
revoke all on public.duk_low_stock_acknowledgements from public,anon,authenticated;
grant select on public.duk_low_stock_acknowledgements to authenticated;
grant all on public.duk_low_stock_acknowledgements to service_role;

create or replace function public.duk_acknowledge_low_stock_alert(
 p_business_id uuid,p_product_id uuid,p_location_id uuid,p_note text default ''
) returns jsonb
language plpgsql security definer
set search_path=pg_catalog,public,auth
as $fn$
declare
 v_user uuid:=auth.uid();
 v_qty numeric(14,3);
 v_threshold numeric(14,3);
 v_id uuid;
 v_inserted boolean:=false;
begin
 if v_user is null or not exists(select 1 from public.businesses b where b.id=p_business_id and b.owner_user_id=v_user) then
  raise exception 'Business access denied' using errcode='42501';
 end if;
 if p_note is null or length(p_note)>500 then
  raise exception 'Acknowledgement note must be 500 characters or fewer' using errcode='22023';
 end if;
 select b.quantity,(p.reorder_level*coalesce(s.low_stock_multiplier,1))
 into v_qty,v_threshold
 from public.duk_stock_balances b
 join public.duk_products p on p.business_id=b.business_id and p.id=b.product_id and p.is_active
 join public.duk_inventory_locations l on l.business_id=b.business_id and l.id=b.location_id and l.is_active
 left join public.duk_alert_settings s on s.business_id=b.business_id
 where b.business_id=p_business_id and b.product_id=p_product_id and b.location_id=p_location_id
 for update of b;
 if not found or v_qty>v_threshold then
  raise exception 'Low-stock alert is no longer active; refresh inventory insights' using errcode='22023';
 end if;
 insert into public.duk_low_stock_acknowledgements(
  business_id,product_id,location_id,available_quantity,alert_threshold,note,acknowledged_by
 ) values(p_business_id,p_product_id,p_location_id,v_qty,v_threshold,trim(p_note),v_user)
 on conflict(business_id,product_id,location_id,available_quantity,alert_threshold) do nothing
 returning id into v_id;
 v_inserted:=v_id is not null;
 if v_id is null then
  select id into v_id from public.duk_low_stock_acknowledgements
  where business_id=p_business_id and product_id=p_product_id and location_id=p_location_id
   and available_quantity=v_qty and alert_threshold=v_threshold;
 end if;
 return jsonb_build_object('success',true,'duplicate',not v_inserted,'acknowledgement_id',v_id,
  'available_quantity',v_qty,'alert_threshold',v_threshold);
end;
$fn$;
revoke all on function public.duk_acknowledge_low_stock_alert(uuid,uuid,uuid,text) from public,anon;
grant execute on function public.duk_acknowledge_low_stock_alert(uuid,uuid,uuid,text) to authenticated;

create or replace function public.duk_reject_low_stock_ack_mutation()
returns trigger language plpgsql set search_path=pg_catalog
as $fn$
begin raise exception 'Low-stock acknowledgement history is immutable' using errcode='55000'; end;
$fn$;
revoke all on function public.duk_reject_low_stock_ack_mutation() from public,anon,authenticated;
create trigger duk_low_stock_ack_immutable before update or delete on public.duk_low_stock_acknowledgements
for each row execute function public.duk_reject_low_stock_ack_mutation();

commit;
