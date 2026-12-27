-- Batch 22: immutable supplier purchase-return posting audit.
-- Branch-only migration; CI applies this only to disposable PostgreSQL.
begin;

create table public.duk_purchase_return_events (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null,
 return_id uuid not null,
 purchase_id uuid not null,
 stock_transaction_id uuid,
 event_type text not null check(event_type='purchase_return_posted'),
 reason text not null check(length(trim(reason)) between 1 and 500),
 actor_user_id uuid references auth.users(id) on delete set null,
 occurred_at timestamptz not null default now(),
 unique(business_id,return_id,event_type),
 foreign key(business_id,return_id) references public.duk_purchase_returns(business_id,id),
 foreign key(business_id,purchase_id) references public.duk_purchases(business_id,id),
 foreign key(business_id,stock_transaction_id) references public.duk_stock_transactions(business_id,id)
);
create index duk_purchase_return_events_purchase_idx
 on public.duk_purchase_return_events(business_id,purchase_id,occurred_at desc);

alter table public.duk_purchase_return_events enable row level security;
create policy duk_purchase_return_events_owner_read on public.duk_purchase_return_events
 for select to authenticated using(exists(
  select 1 from public.businesses b where b.id=duk_purchase_return_events.business_id
   and b.owner_user_id=(select auth.uid())
 ));
revoke all on public.duk_purchase_return_events from public,anon,authenticated;
grant select on public.duk_purchase_return_events to authenticated;
grant all on public.duk_purchase_return_events to service_role;

create or replace function public.duk_audit_purchase_return_posted()
returns trigger language plpgsql security definer
set search_path=pg_catalog,public,auth
as $fn$
begin
 if new.stock_transaction_id is not null then
  insert into public.duk_purchase_return_events(
   business_id,return_id,purchase_id,stock_transaction_id,event_type,reason,actor_user_id
  ) values(
   new.business_id,new.id,new.purchase_id,new.stock_transaction_id,
   'purchase_return_posted',new.reason,new.created_by
  ) on conflict(business_id,return_id,event_type) do nothing;
 end if;
 return new;
end;
$fn$;
revoke all on function public.duk_audit_purchase_return_posted() from public,anon,authenticated;
create trigger duk_purchase_return_posted_audit
 after insert or update of stock_transaction_id on public.duk_purchase_returns
 for each row execute function public.duk_audit_purchase_return_posted();

create or replace function public.duk_reject_purchase_return_event_mutation()
returns trigger language plpgsql
set search_path=pg_catalog
as $fn$
begin
 raise exception 'Purchase return audit events are immutable' using errcode='55000';
end;
$fn$;
revoke all on function public.duk_reject_purchase_return_event_mutation() from public,anon,authenticated;
create trigger duk_purchase_return_event_immutable
 before update or delete on public.duk_purchase_return_events
 for each row execute function public.duk_reject_purchase_return_event_mutation();

commit;
