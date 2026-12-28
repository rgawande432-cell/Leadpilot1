-- Batch 21: immutable audit history for owner-confirmed stock adjustments.
-- CI applies this migration only to disposable PostgreSQL; never apply to production here.
begin;

create table public.duk_stock_adjustment_events (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null,
 adjustment_id uuid not null,
 location_id uuid not null,
 stock_transaction_id uuid not null,
 reason text not null check(length(trim(reason)) between 1 and 500),
 event_type text not null check(event_type='stock_adjustment_posted'),
 actor_user_id uuid references auth.users(id) on delete set null,
 occurred_at timestamptz not null default now(),
 unique(business_id,adjustment_id,event_type),
 foreign key(business_id,adjustment_id) references public.duk_stock_adjustments(business_id,id),
 foreign key(business_id,location_id) references public.duk_inventory_locations(business_id,id),
 foreign key(business_id,stock_transaction_id) references public.duk_stock_transactions(business_id,id)
);
create index duk_stock_adjustment_events_business_time_idx
 on public.duk_stock_adjustment_events(business_id,occurred_at desc);
create index duk_stock_adjustment_events_location_time_idx
 on public.duk_stock_adjustment_events(business_id,location_id,occurred_at desc);

alter table public.duk_stock_adjustment_events enable row level security;
create policy duk_stock_adjustment_events_owner_read on public.duk_stock_adjustment_events
 for select to authenticated using(exists(
  select 1 from public.businesses b where b.id=duk_stock_adjustment_events.business_id
   and b.owner_user_id=(select auth.uid())
 ));
revoke all on public.duk_stock_adjustment_events from public,anon,authenticated;
grant select on public.duk_stock_adjustment_events to authenticated;
grant all on public.duk_stock_adjustment_events to service_role;

create or replace function public.duk_audit_stock_adjustment_posted()
returns trigger language plpgsql security definer
set search_path=pg_catalog,public,auth
as $fn$
begin
 if old.stock_transaction_id is null and new.stock_transaction_id is not null then
  insert into public.duk_stock_adjustment_events(
   business_id,adjustment_id,location_id,stock_transaction_id,reason,event_type,actor_user_id
  ) values(
   new.business_id,new.id,new.location_id,new.stock_transaction_id,new.reason,
   'stock_adjustment_posted',new.created_by
  ) on conflict(business_id,adjustment_id,event_type) do nothing;
 end if;
 return new;
end;
$fn$;
revoke all on function public.duk_audit_stock_adjustment_posted() from public,anon,authenticated;
create trigger duk_stock_adjustment_posted_audit
 after update of stock_transaction_id on public.duk_stock_adjustments
 for each row execute function public.duk_audit_stock_adjustment_posted();

create or replace function public.duk_reject_stock_adjustment_event_mutation()
returns trigger language plpgsql
set search_path=pg_catalog
as $fn$
begin
 raise exception 'Stock adjustment audit events are immutable' using errcode='55000';
end;
$fn$;
revoke all on function public.duk_reject_stock_adjustment_event_mutation() from public,anon,authenticated;
create trigger duk_stock_adjustment_event_immutable
 before update or delete on public.duk_stock_adjustment_events
 for each row execute function public.duk_reject_stock_adjustment_event_mutation();

commit;
