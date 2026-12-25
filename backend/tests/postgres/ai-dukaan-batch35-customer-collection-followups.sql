-- Batch 35 collection follow-up append-only, owner and tenant security checks; disposable PostgreSQL only.
\set ON_ERROR_STOP on
do $$
begin
 if not exists(select 1 from information_schema.tables where table_schema='public' and table_name='duk_customer_collection_followups') then
  raise exception 'collection follow-up table missing';
 end if;
 if not has_table_privilege('authenticated','public.duk_customer_collection_followups','SELECT')
  or has_table_privilege('authenticated','public.duk_customer_collection_followups','INSERT')
  or has_table_privilege('authenticated','public.duk_customer_collection_followups','UPDATE')
  or has_table_privilege('authenticated','public.duk_customer_collection_followups','DELETE')
  or has_table_privilege('anon','public.duk_customer_collection_followups','SELECT') then
  raise exception 'collection follow-ups must be authenticated read-only';
 end if;
 if not has_function_privilege('authenticated',
  'public.duk_record_customer_collection_followup(uuid,uuid,date,numeric,text,text,boolean)','EXECUTE')
  or has_function_privilege('anon',
  'public.duk_record_customer_collection_followup(uuid,uuid,date,numeric,text,text,boolean)','EXECUTE') then
  raise exception 'follow-up RPC grants are incorrect';
 end if;
 if not exists(select 1 from pg_trigger where tgname='duk_customer_collection_followup_immutable' and not tgisinternal) then
  raise exception 'follow-up immutability trigger missing';
 end if;
 if not exists(select 1 from pg_class where oid='public.duk_customer_collection_followups'::regclass and relrowsecurity) then
  raise exception 'follow-up RLS is not enabled';
 end if;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
do $$ begin
 if exists(select 1 from public.duk_customer_collection_followups where business_id<>'22222222-2222-4222-8222-222222222222') then
  raise exception 'owner received another tenant follow-up rows';
 end if;
end $$;
select public.duk_record_customer_collection_followup(
 '22222222-2222-4222-8222-222222222222','b2500000-0000-4000-8000-000000000001',
 current_date+7,30,'Customer agreed to pay next week','batch35-followup-key-001',true
) ->> 'followup_id' as followup_id \gset
select set_config('test.followup_id', :'followup_id', false);
do $$
begin
 if not exists(select 1 from public.duk_customer_collection_followups
  where id=current_setting('test.followup_id')::uuid and sale_id='b2500000-0000-4000-8000-000000000001'
   and promised_amount=30 and note='Customer agreed to pay next week'
   and actor_user_id='11111111-1111-4111-8111-111111111111') then
  raise exception 'owner-confirmed collection follow-up was not recorded correctly';
 end if;
end $$;
do $$
declare v jsonb;
begin
 v:=public.duk_record_customer_collection_followup(
  '22222222-2222-4222-8222-222222222222','b2500000-0000-4000-8000-000000000001',
  current_date+7,30,'Customer agreed to pay next week','batch35-followup-key-001',true);
 if v->>'duplicate'<>'true' or v->>'followup_id'<>current_setting('test.followup_id') then
  raise exception 'same-key follow-up retry was not idempotent';
 end if;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
do $$ begin
 if exists(select 1 from public.duk_customer_collection_followups where business_id='22222222-2222-4222-8222-222222222222') then
  raise exception 'foreign tenant can read collection follow-ups';
 end if;
end $$;
reset role;
