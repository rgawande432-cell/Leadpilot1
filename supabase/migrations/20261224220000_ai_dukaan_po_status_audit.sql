-- AI Dukaan Manager Batch 17: immutable purchase-order lifecycle audit history.
-- Branch-only migration; CI applies only to disposable PostgreSQL.
begin;

create table public.duk_purchase_order_status_events (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null,
 purchase_order_id uuid not null,
 from_status text,
 to_status text not null check(to_status in('draft','approved','sent','partially_received','received','cancelled')),
 actor_user_id uuid references auth.users(id) on delete set null,
 occurred_at timestamptz not null default clock_timestamp(),
 constraint duk_po_status_events_order_fk
  foreign key(business_id,purchase_order_id)
  references public.duk_purchase_orders(business_id,id) on delete cascade
);
create index duk_po_status_events_order_time_idx
 on public.duk_purchase_order_status_events(business_id,purchase_order_id,occurred_at,id);

alter table public.duk_purchase_order_status_events enable row level security;
create policy duk_po_status_events_owner_read
 on public.duk_purchase_order_status_events for select to authenticated
 using(exists(select 1 from public.businesses b
  where b.id=duk_purchase_order_status_events.business_id
   and b.owner_user_id=(select auth.uid())));
revoke all on public.duk_purchase_order_status_events from public,anon,authenticated;
grant select on public.duk_purchase_order_status_events to authenticated;
grant all on public.duk_purchase_order_status_events to service_role;

create or replace function public.duk_record_purchase_order_status_event()
returns trigger language plpgsql security definer
set search_path=pg_catalog,public,auth
as $fn$
begin
 if tg_op='INSERT' then
  insert into public.duk_purchase_order_status_events(
   business_id,purchase_order_id,from_status,to_status,actor_user_id
  ) values(new.business_id,new.id,null,new.status,coalesce(auth.uid(),new.created_by));
 elsif new.status is distinct from old.status then
  insert into public.duk_purchase_order_status_events(
   business_id,purchase_order_id,from_status,to_status,actor_user_id
  ) values(new.business_id,new.id,old.status,new.status,coalesce(auth.uid(),new.approved_by,new.created_by));
 end if;
 return new;
end;
$fn$;
revoke all on function public.duk_record_purchase_order_status_event() from public,anon,authenticated;

create trigger duk_purchase_orders_status_audit
 after insert or update of status on public.duk_purchase_orders
 for each row execute function public.duk_record_purchase_order_status_event();

create or replace function public.duk_reject_po_status_event_mutation()
returns trigger language plpgsql set search_path=pg_catalog
as $fn$
begin
 raise exception 'Purchase order status history is immutable' using errcode='55000';
end;
$fn$;
revoke all on function public.duk_reject_po_status_event_mutation() from public,anon,authenticated;
create trigger duk_purchase_order_status_events_immutable
 before update or delete on public.duk_purchase_order_status_events
 for each row execute function public.duk_reject_po_status_event_mutation();

commit;
