-- Batch 18: immutable purchase-order receipt posting audit.
-- Branch-only migration; CI applies this only to disposable PostgreSQL.
begin;

create table public.duk_purchase_order_receipt_events (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null,
 receipt_id uuid not null,
 purchase_order_id uuid not null,
 purchase_id uuid not null,
 event_type text not null check(event_type='receipt_posted'),
 supplier_invoice_reference text not null,
 actor_user_id uuid references auth.users(id) on delete set null,
 occurred_at timestamptz not null default now(),
 unique(business_id,receipt_id,event_type),
 foreign key(business_id,receipt_id)
  references public.duk_purchase_order_receipts(business_id,id) on delete cascade,
 foreign key(business_id,purchase_order_id)
  references public.duk_purchase_orders(business_id,id),
 foreign key(business_id,purchase_id)
  references public.duk_purchases(business_id,id)
);
create index duk_po_receipt_events_order_idx
 on public.duk_purchase_order_receipt_events(business_id,purchase_order_id,occurred_at desc);

alter table public.duk_purchase_order_receipt_events enable row level security;
create policy duk_po_receipt_events_owner_read on public.duk_purchase_order_receipt_events
 for select to authenticated using(exists(
  select 1 from public.businesses b where b.id=duk_purchase_order_receipt_events.business_id
   and b.owner_user_id=(select auth.uid())
 ));
revoke all on public.duk_purchase_order_receipt_events from anon,authenticated;
grant select on public.duk_purchase_order_receipt_events to authenticated;
grant all on public.duk_purchase_order_receipt_events to service_role;

create or replace function public.duk_audit_purchase_order_receipt_posted()
returns trigger language plpgsql security definer
set search_path=pg_catalog,public,auth
as $fn$
begin
 if old.purchase_id is null and new.purchase_id is not null then
  insert into public.duk_purchase_order_receipt_events(
   business_id,receipt_id,purchase_order_id,purchase_id,event_type,
   supplier_invoice_reference,actor_user_id
  ) values(
   new.business_id,new.id,new.purchase_order_id,new.purchase_id,'receipt_posted',
   new.supplier_invoice_reference,new.received_by
  );
 end if;
 return new;
end;
$fn$;
revoke all on function public.duk_audit_purchase_order_receipt_posted() from public,anon,authenticated;
create trigger duk_po_receipt_posted_audit
 after update of purchase_id on public.duk_purchase_order_receipts
 for each row execute function public.duk_audit_purchase_order_receipt_posted();

create or replace function public.duk_reject_po_receipt_event_mutation()
returns trigger language plpgsql
set search_path=pg_catalog
as $fn$
begin
 raise exception 'Purchase order receipt audit events are immutable' using errcode='55000';
end;
$fn$;
revoke all on function public.duk_reject_po_receipt_event_mutation() from public,anon,authenticated;
create trigger duk_po_receipt_event_immutable
 before update or delete on public.duk_purchase_order_receipt_events
 for each row execute function public.duk_reject_po_receipt_event_mutation();

commit;
