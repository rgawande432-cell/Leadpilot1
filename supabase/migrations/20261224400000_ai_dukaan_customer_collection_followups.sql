-- Batch 35: owner-confirmed, append-only invoice collection follow-up commitments.
begin;
create table public.duk_customer_collection_followups (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null,
 sale_id uuid not null,
 customer_id uuid not null,
 promised_date date not null check(promised_date>=current_date and promised_date<=current_date+365),
 promised_amount numeric(14,2) not null check(promised_amount>0 and promised_amount=round(promised_amount,2)),
 note text not null default '' check(length(note)<=500),
 idempotency_key text not null check(length(idempotency_key) between 8 and 128),
 request_hash text not null check(request_hash ~ '^[0-9a-f]{32}$'),
 actor_user_id uuid not null references auth.users(id),
 occurred_at timestamptz not null default now(),
 unique(business_id,id),
 unique(business_id,idempotency_key),
 foreign key(business_id,sale_id) references public.duk_sales(business_id,id),
 foreign key(business_id,customer_id) references public.duk_customers(business_id,id)
);
create index duk_customer_collection_followups_sale_idx
 on public.duk_customer_collection_followups(business_id,sale_id,occurred_at desc);
alter table public.duk_customer_collection_followups enable row level security;
create policy duk_customer_collection_followups_owner_read on public.duk_customer_collection_followups
 for select to authenticated using(exists(select 1 from public.businesses b
  where b.id=duk_customer_collection_followups.business_id and b.owner_user_id=(select auth.uid())));
revoke all on public.duk_customer_collection_followups from public,anon,authenticated;
grant select on public.duk_customer_collection_followups to authenticated;
grant all on public.duk_customer_collection_followups to service_role;

create or replace function public.duk_record_customer_collection_followup(
 p_business_id uuid,p_sale_id uuid,p_promised_date date,p_promised_amount numeric,
 p_note text,p_idempotency_key text,p_owner_confirmed boolean default false
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,public,auth
as $fn$
declare
 v_user uuid:=auth.uid(); v_customer uuid; v_outstanding numeric(14,2);
 v_hash text; v_old_hash text; v_followup uuid; v_promised_total numeric(14,2);
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_owner_confirmed is distinct from true then raise exception 'Explicit owner confirmation is required' using errcode='42501'; end if;
 if not exists(select 1 from public.businesses b where b.id=p_business_id and b.owner_user_id=v_user) then
  raise exception 'Business access denied' using errcode='42501';
 end if;
 if p_promised_date is null or p_promised_date<current_date or p_promised_date>current_date+365 then
  raise exception 'Promise date must be within the next 365 days' using errcode='22023';
 end if;
 if p_promised_amount is null or p_promised_amount<=0 or p_promised_amount<>round(p_promised_amount,2) then
  raise exception 'Promised amount must be positive with at most two decimals' using errcode='22023';
 end if;
 if length(coalesce(p_note,''))>500 then raise exception 'Follow-up note is too long' using errcode='22023'; end if;
 if p_idempotency_key is null or length(p_idempotency_key) not between 8 and 128 then
  raise exception 'Invalid idempotency key' using errcode='22023';
 end if;
 v_hash:=md5(jsonb_build_object('business',p_business_id,'sale',p_sale_id,'date',p_promised_date,
  'amount',p_promised_amount,'note',coalesce(p_note,''))::text);
 perform pg_advisory_xact_lock(hashtextextended(p_business_id::text||':collection-followup:'||p_idempotency_key,0));
 -- Resolve retries before reading the mutable balance so a replay remains idempotent
 -- even after a later payment settles the invoice.
 select id,request_hash into v_followup,v_old_hash from public.duk_customer_collection_followups
  where business_id=p_business_id and idempotency_key=p_idempotency_key;
 if v_followup is not null then
  if v_old_hash<>v_hash then raise exception 'Idempotency key reused with different follow-up' using errcode='22023'; end if;
  return jsonb_build_object('success',true,'duplicate',true,'followup_id',v_followup);
 end if;
 select s.customer_id,st.outstanding_balance into v_customer,v_outstanding
 from public.duk_sales s join public.duk_sale_reconciliation_by_sale st
  on st.business_id=s.business_id and st.sale_id=s.id
 where s.business_id=p_business_id and s.id=p_sale_id for update of s;
 if not found or v_customer is null or v_outstanding<=0 then
  raise exception 'Open customer invoice not found in this business' using errcode='22023';
 end if;
 if p_promised_amount>v_outstanding then
  raise exception 'Promised amount exceeds current outstanding balance' using errcode='22023';
 end if;
 select coalesce(sum(promised_amount),0)::numeric(14,2) into v_promised_total
 from public.duk_customer_collection_followups
 where business_id=p_business_id and sale_id=p_sale_id;
 if v_promised_total+p_promised_amount>v_outstanding then
  raise exception 'Cumulative promises exceed current invoice outstanding balance' using errcode='23514';
 end if;
 insert into public.duk_customer_collection_followups(
  business_id,sale_id,customer_id,promised_date,promised_amount,note,idempotency_key,request_hash,actor_user_id
 ) values(p_business_id,p_sale_id,v_customer,p_promised_date,p_promised_amount,coalesce(p_note,''),p_idempotency_key,v_hash,v_user)
 returning id into v_followup;
 return jsonb_build_object('success',true,'duplicate',false,'followup_id',v_followup);
end;
$fn$;
revoke all on function public.duk_record_customer_collection_followup(uuid,uuid,date,numeric,text,text,boolean) from public,anon;
grant execute on function public.duk_record_customer_collection_followup(uuid,uuid,date,numeric,text,text,boolean) to authenticated;
create or replace function public.duk_reject_customer_collection_followup_mutation()
returns trigger language plpgsql set search_path=pg_catalog
as $fn$ begin raise exception 'Customer collection follow-ups are immutable' using errcode='55000'; end; $fn$;
revoke all on function public.duk_reject_customer_collection_followup_mutation() from public,anon,authenticated;
create trigger duk_customer_collection_followup_immutable
 before update or delete on public.duk_customer_collection_followups
 for each row execute function public.duk_reject_customer_collection_followup_mutation();
comment on table public.duk_customer_collection_followups is
 'Append-only owner-confirmed collection promises; no customer messaging or payment posting.';
commit;
