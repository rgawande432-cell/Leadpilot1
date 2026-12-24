-- Batch 26: tenant-scoped immutable customer sale payment ledger.
-- Branch-only migration; CI applies this only to disposable PostgreSQL.
begin;
create table public.duk_sale_payment_events (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null,
 sale_id uuid not null,
 idempotency_key text not null check(length(idempotency_key) between 8 and 128),
 request_hash text not null check(request_hash ~ '^[0-9a-f]{32}$'),
 amount numeric(14,2) not null check(amount>0),
 payment_method text not null check(payment_method in ('cash','upi','card','bank_transfer','cheque','other')),
 reference text not null default '' check(length(reference)<=120),
 actor_user_id uuid references auth.users(id) on delete set null,
 occurred_at timestamptz not null default now(),
 unique(business_id,id),
 unique(business_id,idempotency_key),
 foreign key(business_id,sale_id) references public.duk_sales(business_id,id)
);
create index duk_sale_payment_events_sale_idx
 on public.duk_sale_payment_events(business_id,sale_id,occurred_at desc);
alter table public.duk_sale_payment_events enable row level security;
create policy duk_sale_payment_events_owner_read on public.duk_sale_payment_events
 for select to authenticated using(exists(
  select 1 from public.businesses b where b.id=duk_sale_payment_events.business_id
   and b.owner_user_id=(select auth.uid())
 ));
revoke all on public.duk_sale_payment_events from anon,authenticated;
grant select on public.duk_sale_payment_events to authenticated;
grant all on public.duk_sale_payment_events to service_role;

create or replace function public.duk_record_sale_payment(
 p_business_id uuid,p_sale_id uuid,p_amount numeric,p_payment_method text,
 p_idempotency_key text,p_reference text default '',p_owner_confirmed boolean default false
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,public,auth
as $fn$
declare
 v_user uuid:=auth.uid(); v_sale public.duk_sales%rowtype;
 v_hash text; v_old_hash text; v_payment uuid; v_paid numeric(14,2); v_remaining numeric(14,2);
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_owner_confirmed is distinct from true then raise exception 'Explicit owner confirmation is required' using errcode='42501'; end if;
 if not exists(select 1 from public.businesses b where b.id=p_business_id and b.owner_user_id=v_user) then
  raise exception 'Business access denied' using errcode='42501';
 end if;
 if p_amount is null or p_amount<=0 or p_amount<>round(p_amount,2) then
  raise exception 'Payment amount must be positive with at most two decimals' using errcode='22023';
 end if;
 if p_payment_method not in('cash','upi','card','bank_transfer','cheque','other') then
  raise exception 'Unsupported payment method' using errcode='22023';
 end if;
 if p_idempotency_key is null or length(p_idempotency_key) not between 8 and 128 then
  raise exception 'Invalid idempotency key' using errcode='22023';
 end if;
 if length(coalesce(p_reference,''))>120 then raise exception 'Payment reference is too long' using errcode='22023'; end if;
 v_hash:=md5(jsonb_build_object('business',p_business_id,'sale',p_sale_id,'amount',p_amount,
  'method',p_payment_method,'reference',coalesce(p_reference,''))::text);
 perform pg_advisory_xact_lock(hashtextextended(p_business_id::text||':sale-payment:'||p_idempotency_key,0));
 select * into v_sale from public.duk_sales
  where business_id=p_business_id and id=p_sale_id for update;
 if not found then raise exception 'Sale not found in this business' using errcode='22023'; end if;
 if v_sale.stock_transaction_id is null then raise exception 'Only posted sales can receive payments' using errcode='22023'; end if;
 select id,request_hash into v_payment,v_old_hash from public.duk_sale_payment_events
  where business_id=p_business_id and idempotency_key=p_idempotency_key;
 if v_payment is not null then
  if v_old_hash<>v_hash then raise exception 'Idempotency key reused with different payment' using errcode='22023'; end if;
  return jsonb_build_object('success',true,'duplicate',true,'payment_id',v_payment);
 end if;
 select coalesce(sum(amount),0) into v_paid from public.duk_sale_payment_events
  where business_id=p_business_id and sale_id=p_sale_id;
 v_remaining:=round(v_sale.subtotal-v_paid,2);
 if p_amount>v_remaining then raise exception 'Payment exceeds remaining sale balance' using errcode='22023'; end if;
 insert into public.duk_sale_payment_events(business_id,sale_id,idempotency_key,request_hash,amount,payment_method,reference,actor_user_id)
 values(p_business_id,p_sale_id,p_idempotency_key,v_hash,p_amount,p_payment_method,coalesce(p_reference,''),v_user)
 returning id into v_payment;
 return jsonb_build_object('success',true,'duplicate',false,'payment_id',v_payment,
  'paid_total',round(v_paid+p_amount,2),'remaining',round(v_remaining-p_amount,2));
end;
$fn$;
revoke all on function public.duk_record_sale_payment(uuid,uuid,numeric,text,text,text,boolean) from public,anon;
grant execute on function public.duk_record_sale_payment(uuid,uuid,numeric,text,text,text,boolean) to authenticated;

create or replace function public.duk_reject_sale_payment_mutation()
returns trigger language plpgsql set search_path=pg_catalog
as $fn$
begin raise exception 'Sale payment events are immutable' using errcode='55000'; end;
$fn$;
revoke all on function public.duk_reject_sale_payment_mutation() from public,anon,authenticated;
create trigger duk_sale_payment_event_immutable
 before update or delete on public.duk_sale_payment_events
 for each row execute function public.duk_reject_sale_payment_mutation();
commit;
