-- Batch 27: immutable, tenant-scoped customer payment refund ledger.
-- Branch-only migration; CI applies this only to disposable PostgreSQL.
begin;
create table public.duk_sale_payment_refund_events (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null,
 payment_id uuid not null,
 sale_id uuid not null,
 idempotency_key text not null check(length(idempotency_key) between 8 and 128),
 request_hash text not null check(request_hash ~ '^[0-9a-f]{32}$'),
 amount numeric(14,2) not null check(amount>0),
 reason text not null check(length(btrim(reason)) between 3 and 240),
 reference text not null default '' check(length(reference)<=120),
 actor_user_id uuid references auth.users(id) on delete set null,
 occurred_at timestamptz not null default now(),
 unique(business_id,id),
 unique(business_id,idempotency_key),
 foreign key(business_id,payment_id) references public.duk_sale_payment_events(business_id,id),
 foreign key(business_id,sale_id) references public.duk_sales(business_id,id)
);
create index duk_sale_payment_refunds_payment_idx
 on public.duk_sale_payment_refund_events(business_id,payment_id,occurred_at desc);
alter table public.duk_sale_payment_refund_events enable row level security;
create policy duk_sale_payment_refunds_owner_read on public.duk_sale_payment_refund_events
 for select to authenticated using(exists(
  select 1 from public.businesses b where b.id=duk_sale_payment_refund_events.business_id
   and b.owner_user_id=(select auth.uid())
 ));
revoke all on public.duk_sale_payment_refund_events from anon,authenticated;
grant select on public.duk_sale_payment_refund_events to authenticated;
grant all on public.duk_sale_payment_refund_events to service_role;

create or replace function public.duk_record_sale_payment_refund(
 p_business_id uuid,p_payment_id uuid,p_amount numeric,p_reason text,
 p_idempotency_key text,p_reference text default '',p_owner_confirmed boolean default false
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,public,auth
as $fn$
declare
 v_user uuid:=auth.uid(); v_payment public.duk_sale_payment_events%rowtype;
 v_hash text; v_old_hash text; v_refund uuid; v_refunded numeric(14,2); v_remaining numeric(14,2);
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_owner_confirmed is distinct from true then raise exception 'Explicit owner confirmation is required' using errcode='42501'; end if;
 if not exists(select 1 from public.businesses b where b.id=p_business_id and b.owner_user_id=v_user) then
  raise exception 'Business access denied' using errcode='42501';
 end if;
 if p_amount is null or p_amount<=0 or p_amount<>round(p_amount,2) then
  raise exception 'Refund amount must be positive with at most two decimals' using errcode='22023';
 end if;
 if p_reason is null or length(btrim(p_reason)) not between 3 and 240 then
  raise exception 'A refund reason between 3 and 240 characters is required' using errcode='22023';
 end if;
 if p_idempotency_key is null or length(p_idempotency_key) not between 8 and 128 then
  raise exception 'Invalid idempotency key' using errcode='22023';
 end if;
 if length(coalesce(p_reference,''))>120 then raise exception 'Refund reference is too long' using errcode='22023'; end if;
 v_hash:=md5(jsonb_build_object('business',p_business_id,'payment',p_payment_id,'amount',p_amount,
  'reason',btrim(p_reason),'reference',coalesce(p_reference,''))::text);
 perform pg_advisory_xact_lock(hashtextextended(p_business_id::text||':sale-refund:'||p_idempotency_key,0));
 select * into v_payment from public.duk_sale_payment_events
  where business_id=p_business_id and id=p_payment_id for update;
 if not found then raise exception 'Original payment not found in this business' using errcode='22023'; end if;
 select id,request_hash into v_refund,v_old_hash from public.duk_sale_payment_refund_events
  where business_id=p_business_id and idempotency_key=p_idempotency_key;
 if v_refund is not null then
  if v_old_hash<>v_hash then raise exception 'Idempotency key reused with different refund' using errcode='22023'; end if;
  return jsonb_build_object('success',true,'duplicate',true,'refund_id',v_refund);
 end if;
 select coalesce(sum(amount),0) into v_refunded from public.duk_sale_payment_refund_events
  where business_id=p_business_id and payment_id=p_payment_id;
 v_remaining:=round(v_payment.amount-v_refunded,2);
 if p_amount>v_remaining then raise exception 'Refund exceeds unrefunded payment balance' using errcode='22023'; end if;
 insert into public.duk_sale_payment_refund_events(
  business_id,payment_id,sale_id,idempotency_key,request_hash,amount,reason,reference,actor_user_id
 ) values(
  p_business_id,p_payment_id,v_payment.sale_id,p_idempotency_key,v_hash,p_amount,btrim(p_reason),coalesce(p_reference,''),v_user
 ) returning id into v_refund;
 return jsonb_build_object('success',true,'duplicate',false,'refund_id',v_refund,
  'refunded_total',round(v_refunded+p_amount,2),'remaining',round(v_remaining-p_amount,2));
end;
$fn$;
revoke all on function public.duk_record_sale_payment_refund(uuid,uuid,numeric,text,text,text,boolean) from public,anon;
grant execute on function public.duk_record_sale_payment_refund(uuid,uuid,numeric,text,text,text,boolean) to authenticated;

create or replace function public.duk_reject_sale_payment_refund_mutation()
returns trigger language plpgsql set search_path=pg_catalog
as $fn$
begin raise exception 'Sale payment refund events are immutable' using errcode='55000'; end;
$fn$;
revoke all on function public.duk_reject_sale_payment_refund_mutation() from public,anon,authenticated;
create trigger duk_sale_payment_refund_event_immutable
 before update or delete on public.duk_sale_payment_refund_events
 for each row execute function public.duk_reject_sale_payment_refund_mutation();
commit;
