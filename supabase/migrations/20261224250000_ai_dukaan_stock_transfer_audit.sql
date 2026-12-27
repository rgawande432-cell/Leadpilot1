-- Batch 20: immutable audit history for atomic stock transfers.
-- CI applies this migration only to disposable PostgreSQL; never apply to production here.
begin;

create table public.duk_stock_transfer_events (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null,
 transfer_id uuid not null,
 source_location_id uuid not null,
 destination_location_id uuid not null,
 source_transaction_id uuid not null,
 destination_transaction_id uuid not null,
 event_type text not null check(event_type='stock_transfer_posted'),
 actor_user_id uuid references auth.users(id) on delete set null,
 occurred_at timestamptz not null default now(),
 unique(business_id,transfer_id,event_type),
 foreign key(business_id,transfer_id) references public.duk_stock_transfers(business_id,id),
 foreign key(business_id,source_location_id) references public.duk_inventory_locations(business_id,id),
 foreign key(business_id,destination_location_id) references public.duk_inventory_locations(business_id,id),
 foreign key(business_id,source_transaction_id) references public.duk_stock_transactions(business_id,id) deferrable initially deferred,
 foreign key(business_id,destination_transaction_id) references public.duk_stock_transactions(business_id,id) deferrable initially deferred,
 constraint duk_stock_transfer_events_distinct_locations check(source_location_id<>destination_location_id)
);
create index duk_stock_transfer_events_business_time_idx
 on public.duk_stock_transfer_events(business_id,occurred_at desc);
create index duk_stock_transfer_events_location_time_idx
 on public.duk_stock_transfer_events(business_id,source_location_id,destination_location_id,occurred_at desc);

alter table public.duk_stock_transfer_events enable row level security;
create policy duk_stock_transfer_events_owner_read on public.duk_stock_transfer_events
 for select to authenticated using(exists(
  select 1 from public.businesses b where b.id=duk_stock_transfer_events.business_id
   and b.owner_user_id=(select auth.uid())
 ));
revoke all on public.duk_stock_transfer_events from public,anon,authenticated;
grant select on public.duk_stock_transfer_events to authenticated;
grant all on public.duk_stock_transfer_events to service_role;

create or replace function public.duk_audit_stock_transfer_posted()
returns trigger language plpgsql security definer
set search_path=pg_catalog,public,auth
as $fn$
begin
 insert into public.duk_stock_transfer_events(
  business_id,transfer_id,source_location_id,destination_location_id,
  source_transaction_id,destination_transaction_id,event_type,actor_user_id
 ) values(
  new.business_id,new.id,new.source_location_id,new.destination_location_id,
  new.source_transaction_id,new.destination_transaction_id,'stock_transfer_posted',new.created_by
 ) on conflict(business_id,transfer_id,event_type) do nothing;
 return new;
end;
$fn$;
revoke all on function public.duk_audit_stock_transfer_posted() from public,anon,authenticated;
create trigger duk_stock_transfer_posted_audit
 after insert on public.duk_stock_transfers
 for each row execute function public.duk_audit_stock_transfer_posted();

create or replace function public.duk_reject_stock_transfer_event_mutation()
returns trigger language plpgsql
set search_path=pg_catalog
as $fn$
begin
 raise exception 'Stock transfer audit events are immutable' using errcode='55000';
end;
$fn$;
revoke all on function public.duk_reject_stock_transfer_event_mutation() from public,anon,authenticated;
create trigger duk_stock_transfer_event_immutable
 before update or delete on public.duk_stock_transfer_events
 for each row execute function public.duk_reject_stock_transfer_event_mutation();

commit;
