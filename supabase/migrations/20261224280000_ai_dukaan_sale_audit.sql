-- Batch 23: immutable audit trail for posted customer sales.
-- Branch-only migration; CI applies this only to disposable PostgreSQL.
begin;

create table public.duk_sale_events (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null,
 sale_id uuid not null,
 stock_transaction_id uuid,
 event_type text not null check(event_type='sale_posted'),
 actor_user_id uuid references auth.users(id) on delete set null,
 occurred_at timestamptz not null default now(),
 unique(business_id,sale_id,event_type),
 foreign key(business_id,sale_id) references public.duk_sales(business_id,id)
);
create index duk_sale_events_sale_idx
 on public.duk_sale_events(business_id,sale_id,occurred_at desc);

alter table public.duk_sale_events enable row level security;
create policy duk_sale_events_owner_read on public.duk_sale_events
 for select to authenticated using(exists(
  select 1 from public.businesses b where b.id=duk_sale_events.business_id
   and b.owner_user_id=(select auth.uid())
 ));
revoke all on public.duk_sale_events from anon,authenticated;
grant select on public.duk_sale_events to authenticated;
grant all on public.duk_sale_events to service_role;

create or replace function public.duk_audit_sale_posted()
returns trigger language plpgsql security definer
set search_path=pg_catalog,public,auth
as $fn$
begin
 if new.stock_transaction_id is not null then
  insert into public.duk_sale_events(
   business_id,sale_id,stock_transaction_id,event_type,actor_user_id
  ) values(
   new.business_id,new.id,new.stock_transaction_id,'sale_posted',new.created_by
  ) on conflict(business_id,sale_id,event_type) do nothing;
 end if;
 return new;
end;
$fn$;
revoke all on function public.duk_audit_sale_posted() from public,anon,authenticated;
create trigger duk_sale_posted_audit
 after insert or update of stock_transaction_id on public.duk_sales
 for each row execute function public.duk_audit_sale_posted();

create or replace function public.duk_reject_sale_event_mutation()
returns trigger language plpgsql
set search_path=pg_catalog
as $fn$
begin
 raise exception 'Sale audit events are immutable' using errcode='55000';
end;
$fn$;
revoke all on function public.duk_reject_sale_event_mutation() from public,anon,authenticated;
create trigger duk_sale_event_immutable
 before update or delete on public.duk_sale_events
 for each row execute function public.duk_reject_sale_event_mutation();

commit;
