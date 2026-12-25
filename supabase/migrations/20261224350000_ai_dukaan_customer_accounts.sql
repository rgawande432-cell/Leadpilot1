-- Batch 30: explicit tenant-scoped customer identity and consolidated account statements.
-- Existing sales remain unassigned; no name/phone-based backfill is attempted.
begin;

create table public.duk_customers (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 display_name text not null check(length(btrim(display_name)) between 1 and 160),
 phone text not null default '' check(length(phone)<=40),
 email text not null default '' check(length(email)<=254),
 notes text not null default '' check(length(notes)<=500),
 is_active boolean not null default true,
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(business_id,id)
);
create index duk_customers_business_name_idx on public.duk_customers(business_id,lower(display_name));
create index duk_customers_business_phone_idx on public.duk_customers(business_id,phone) where phone<>'';
alter table public.duk_customers enable row level security;
create policy duk_customers_owner_read on public.duk_customers for select to authenticated
 using(exists(select 1 from public.businesses b where b.id=duk_customers.business_id and b.owner_user_id=(select auth.uid())));
create policy duk_customers_owner_insert on public.duk_customers for insert to authenticated
 with check(exists(select 1 from public.businesses b where b.id=duk_customers.business_id and b.owner_user_id=(select auth.uid()))
 and created_by=(select auth.uid()));
create policy duk_customers_owner_update on public.duk_customers for update to authenticated
 using(exists(select 1 from public.businesses b where b.id=duk_customers.business_id and b.owner_user_id=(select auth.uid())))
 with check(exists(select 1 from public.businesses b where b.id=duk_customers.business_id and b.owner_user_id=(select auth.uid())));
revoke all on public.duk_customers from anon,authenticated;
grant select,insert,update on public.duk_customers to authenticated;
grant all on public.duk_customers to service_role;

create trigger duk_customers_updated_at before update on public.duk_customers
 for each row execute function public.duk_set_updated_at();

alter table public.duk_sales add column customer_id uuid;
alter table public.duk_sales add constraint duk_sales_customer_business_fk
 foreign key(business_id,customer_id) references public.duk_customers(business_id,id);
create index duk_sales_customer_date_idx on public.duk_sales(business_id,customer_id,document_date desc)
 where customer_id is not null;

create table public.duk_sale_customer_events (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null,
 sale_id uuid not null,
 customer_id uuid not null,
 previous_customer_id uuid,
 idempotency_key text not null check(length(idempotency_key) between 8 and 128),
 request_hash text not null check(request_hash ~ '^[0-9a-f]{32}$'),
 actor_user_id uuid references auth.users(id) on delete set null,
 occurred_at timestamptz not null default now(),
 unique(business_id,id),
 unique(business_id,idempotency_key),
 foreign key(business_id,sale_id) references public.duk_sales(business_id,id),
 foreign key(business_id,customer_id) references public.duk_customers(business_id,id),
 foreign key(business_id,previous_customer_id) references public.duk_customers(business_id,id)
);
create index duk_sale_customer_events_sale_idx on public.duk_sale_customer_events(business_id,sale_id,occurred_at desc);
alter table public.duk_sale_customer_events enable row level security;
create policy duk_sale_customer_events_owner_read on public.duk_sale_customer_events for select to authenticated
 using(exists(select 1 from public.businesses b where b.id=duk_sale_customer_events.business_id and b.owner_user_id=(select auth.uid())));
revoke all on public.duk_sale_customer_events from anon,authenticated;
grant select on public.duk_sale_customer_events to authenticated;
grant all on public.duk_sale_customer_events to service_role;

create or replace function public.duk_assign_sale_customer(
 p_business_id uuid,p_sale_id uuid,p_customer_id uuid,p_idempotency_key text,p_owner_confirmed boolean default false
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,public,auth
as $fn$
declare
 v_user uuid:=auth.uid(); v_sale public.duk_sales%rowtype; v_hash text;
 v_old_hash text; v_event uuid; v_previous uuid;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_owner_confirmed is distinct from true then raise exception 'Explicit owner confirmation is required' using errcode='42501'; end if;
 if not exists(select 1 from public.businesses b where b.id=p_business_id and b.owner_user_id=v_user) then
  raise exception 'Business access denied' using errcode='42501';
 end if;
 if p_idempotency_key is null or length(p_idempotency_key) not between 8 and 128 then
  raise exception 'Invalid idempotency key' using errcode='22023';
 end if;
 v_hash:=md5(jsonb_build_object('business',p_business_id,'sale',p_sale_id,'customer',p_customer_id)::text);
 perform pg_advisory_xact_lock(hashtextextended(p_business_id::text||':sale-customer:'||p_idempotency_key,0));
 select * into v_sale from public.duk_sales where business_id=p_business_id and id=p_sale_id for update;
 if not found then raise exception 'Sale not found in this business' using errcode='22023'; end if;
 if not exists(select 1 from public.duk_customers c where c.business_id=p_business_id and c.id=p_customer_id and c.is_active) then
  raise exception 'Active customer not found in this business' using errcode='22023';
 end if;
 select id,request_hash into v_event,v_old_hash from public.duk_sale_customer_events
  where business_id=p_business_id and idempotency_key=p_idempotency_key;
 if v_event is not null then
  if v_old_hash<>v_hash then raise exception 'Idempotency key reused with different customer assignment' using errcode='22023'; end if;
  return jsonb_build_object('success',true,'duplicate',true,'event_id',v_event);
 end if;
 v_previous:=v_sale.customer_id;
 if v_previous is not distinct from p_customer_id then
  return jsonb_build_object('success',true,'duplicate',true,'unchanged',true);
 end if;
 update public.duk_sales set customer_id=p_customer_id where business_id=p_business_id and id=p_sale_id;
 insert into public.duk_sale_customer_events(business_id,sale_id,customer_id,previous_customer_id,idempotency_key,request_hash,actor_user_id)
 values(p_business_id,p_sale_id,p_customer_id,v_previous,p_idempotency_key,v_hash,v_user) returning id into v_event;
 return jsonb_build_object('success',true,'duplicate',false,'event_id',v_event,'previous_customer_id',v_previous);
end;
$fn$;
revoke all on function public.duk_assign_sale_customer(uuid,uuid,uuid,text,boolean) from public,anon;
grant execute on function public.duk_assign_sale_customer(uuid,uuid,uuid,text,boolean) to authenticated;

create or replace function public.duk_reject_sale_customer_event_mutation()
returns trigger language plpgsql set search_path=pg_catalog
as $fn$
begin raise exception 'Sale customer assignment events are immutable' using errcode='55000'; end;
$fn$;
revoke all on function public.duk_reject_sale_customer_event_mutation() from public,anon,authenticated;
create trigger duk_sale_customer_event_immutable before update or delete on public.duk_sale_customer_events
 for each row execute function public.duk_reject_sale_customer_event_mutation();

create or replace view public.duk_customer_account_statement
with (security_invoker=true) as
select s.business_id,s.customer_id,c.display_name,c.phone,c.email,
 count(*)::bigint as sale_count,
 coalesce(sum(st.subtotal),0)::numeric(14,2) as invoiced_total,
 coalesce(sum(st.payments_received),0)::numeric(14,2) as payments_received,
 coalesce(sum(st.refunds_total),0)::numeric(14,2) as refunds_total,
 coalesce(sum(st.net_received),0)::numeric(14,2) as net_received,
 coalesce(sum(st.outstanding_balance),0)::numeric(14,2) as outstanding_balance,
 coalesce(sum(st.customer_credit),0)::numeric(14,2) as customer_credit,
 min(st.document_date) as first_sale_date,max(st.document_date) as latest_sale_date
from public.duk_sales s
join public.duk_customers c on c.business_id=s.business_id and c.id=s.customer_id
join public.duk_sale_reconciliation_by_sale st on st.business_id=s.business_id and st.sale_id=s.id
where s.customer_id is not null
group by s.business_id,s.customer_id,c.display_name,c.phone,c.email;
grant select on public.duk_customer_account_statement to authenticated;
commit;
