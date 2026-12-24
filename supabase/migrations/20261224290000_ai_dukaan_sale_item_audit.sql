-- Batch 24: immutable customer-sale line snapshots attached to the posted sale audit.
-- Branch-only migration; CI applies this only to disposable PostgreSQL.
begin;
create table public.duk_sale_event_items (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null,
 sale_id uuid not null,
 line_no integer not null check(line_no>0),
 product_id uuid not null,
 quantity numeric(14,3) not null check(quantity>0),
 unit_price numeric(14,2) not null check(unit_price>=0),
 line_total numeric(14,2) not null check(line_total>=0),
 captured_at timestamptz not null default now(),
 unique(business_id,sale_id,line_no),
 foreign key(business_id,sale_id) references public.duk_sales(business_id,id),
 foreign key(business_id,product_id) references public.duk_products(business_id,id)
);
create index duk_sale_event_items_sale_idx on public.duk_sale_event_items(business_id,sale_id,line_no);
alter table public.duk_sale_event_items enable row level security;
create policy duk_sale_event_items_owner_read on public.duk_sale_event_items
 for select to authenticated using(exists(
  select 1 from public.businesses b where b.id=duk_sale_event_items.business_id
   and b.owner_user_id=(select auth.uid())
 ));
revoke all on public.duk_sale_event_items from anon,authenticated;
grant select on public.duk_sale_event_items to authenticated;
grant all on public.duk_sale_event_items to service_role;
create or replace function public.duk_capture_sale_event_items()
returns trigger language plpgsql security definer
set search_path=pg_catalog,public
as $fn$
begin
 insert into public.duk_sale_event_items(business_id,sale_id,line_no,product_id,quantity,unit_price,line_total)
 select i.business_id,i.sale_id,i.line_no,i.product_id,i.quantity,i.unit_price,i.line_total
 from public.duk_sale_items i
 where i.business_id=new.business_id and i.sale_id=new.sale_id
 on conflict(business_id,sale_id,line_no) do nothing;
 return new;
end;
$fn$;
revoke all on function public.duk_capture_sale_event_items() from public,anon,authenticated;
create trigger duk_sale_event_items_capture
 after insert on public.duk_sale_events
 for each row execute function public.duk_capture_sale_event_items();
create or replace function public.duk_reject_sale_event_item_mutation()
returns trigger language plpgsql
set search_path=pg_catalog
as $fn$
begin
 raise exception 'Sale event item snapshots are immutable' using errcode='55000';
end;
$fn$;
revoke all on function public.duk_reject_sale_event_item_mutation() from public,anon,authenticated;
create trigger duk_sale_event_item_immutable
 before update or delete on public.duk_sale_event_items
 for each row execute function public.duk_reject_sale_event_item_mutation();
commit;
