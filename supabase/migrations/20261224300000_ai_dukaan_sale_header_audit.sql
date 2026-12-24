-- Batch 25: immutable customer-sale header snapshots for posted-sale history.
-- Branch-only migration; CI applies this only to disposable PostgreSQL.
begin;
create table public.duk_sale_event_headers (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null,
 sale_id uuid not null,
 location_id uuid not null,
 invoice_number text,
 document_date date not null,
 subtotal numeric(14,2) not null check(subtotal>=0),
 captured_at timestamptz not null default now(),
 unique(business_id,sale_id),
 foreign key(business_id,sale_id) references public.duk_sales(business_id,id),
 foreign key(business_id,location_id) references public.duk_inventory_locations(business_id,id)
);
create index duk_sale_event_headers_sale_idx on public.duk_sale_event_headers(business_id,sale_id);
alter table public.duk_sale_event_headers enable row level security;
create policy duk_sale_event_headers_owner_read on public.duk_sale_event_headers
 for select to authenticated using(exists(
  select 1 from public.businesses b where b.id=duk_sale_event_headers.business_id
   and b.owner_user_id=(select auth.uid())
 ));
revoke all on public.duk_sale_event_headers from anon,authenticated;
grant select on public.duk_sale_event_headers to authenticated;
grant all on public.duk_sale_event_headers to service_role;
create or replace function public.duk_capture_sale_event_header()
returns trigger language plpgsql security definer
set search_path=pg_catalog,public
as $fn$
begin
 insert into public.duk_sale_event_headers(business_id,sale_id,location_id,invoice_number,document_date,subtotal)
 select s.business_id,s.id,s.location_id,s.invoice_number,s.document_date,s.subtotal
 from public.duk_sales s where s.business_id=new.business_id and s.id=new.sale_id
 on conflict(business_id,sale_id) do nothing;
 return new;
end;
$fn$;
revoke all on function public.duk_capture_sale_event_header() from public,anon,authenticated;
create trigger duk_sale_event_header_capture
 after insert on public.duk_sale_events
 for each row execute function public.duk_capture_sale_event_header();
create or replace function public.duk_reject_sale_event_header_mutation()
returns trigger language plpgsql
set search_path=pg_catalog
as $fn$
begin
 raise exception 'Sale event header snapshots are immutable' using errcode='55000';
end;
$fn$;
revoke all on function public.duk_reject_sale_event_header_mutation() from public,anon,authenticated;
create trigger duk_sale_event_header_immutable
 before update or delete on public.duk_sale_event_headers
 for each row execute function public.duk_reject_sale_event_header_mutation();
commit;
