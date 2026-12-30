-- Proposed AI Dukaan staff authorization contract; isolated disposable CI fixture only.
-- This is an executable authorization specification, NOT an application schema
-- migration and does NOT grant staff access to any real AI Dukaan table or RPC.
\set ON_ERROR_STOP on
begin;
drop schema if exists duk_staff_contract_test cascade;
create schema duk_staff_contract_test;
grant usage on schema duk_staff_contract_test to anon, authenticated, service_role;

insert into auth.users(id) values
 ('55555555-5555-4555-8555-555555555555'),
 ('66666666-6666-4666-8666-666666666666'),
 ('77777777-7777-4777-8777-777777777777')
on conflict do nothing;

create table duk_staff_contract_test.memberships(
 business_id uuid not null references public.businesses(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 role_key text not null check(role_key in ('manager','operator','viewer')),
 active boolean not null default true,
 primary key(business_id,user_id)
);
revoke all on duk_staff_contract_test.memberships from public,anon,authenticated,service_role;

insert into duk_staff_contract_test.memberships(business_id,user_id,role_key,active) values
 ('22222222-2222-4222-8222-222222222222','55555555-5555-4555-8555-555555555555','manager',true),
 ('22222222-2222-4222-8222-222222222222','66666666-6666-4666-8666-666666666666','operator',true),
 ('22222222-2222-4222-8222-222222222222','77777777-7777-4777-8777-777777777777','viewer',true),
 ('22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333','manager',false);

create or replace function duk_staff_contract_test.allowed(p_business_id uuid,p_permission text)
returns boolean language plpgsql stable security definer
set search_path=pg_catalog,public,auth,duk_staff_contract_test
as $fn$
declare v_user uuid:=auth.uid(); v_role text; v_db_role text:=current_setting('role',true);
begin
 if v_db_role='service_role' then return true; end if;
 if v_user is null then return false; end if;
 if exists(select 1 from public.businesses b where b.id=p_business_id and b.owner_user_id=v_user) then
  return true;
 end if;
 select m.role_key into v_role from duk_staff_contract_test.memberships m
  where m.business_id=p_business_id and m.user_id=v_user and m.active;
 if v_role is null then return false; end if;
 return case v_role
  when 'manager' then p_permission in ('inventory_read','inventory_write','sales_read','sales_write','purchasing_read','purchasing_write','collections_read')
  when 'operator' then p_permission in ('inventory_read','inventory_write','sales_read','sales_write')
  when 'viewer' then p_permission in ('inventory_read','sales_read','collections_read')
  else false end;
end;
$fn$;
revoke all on function duk_staff_contract_test.allowed(uuid,text) from public;
grant execute on function duk_staff_contract_test.allowed(uuid,text) to anon,authenticated,service_role;

create table duk_staff_contract_test.resources(
 business_id uuid not null references public.businesses(id),
 resource_key text not null,
 primary key(business_id,resource_key)
);
insert into duk_staff_contract_test.resources values
 ('22222222-2222-4222-8222-222222222222','owner-a-secret'),
 ('44444444-4444-4444-8444-444444444444','owner-b-secret');
alter table duk_staff_contract_test.resources enable row level security;
create policy staff_contract_resource_read on duk_staff_contract_test.resources
 for select to anon,authenticated using(duk_staff_contract_test.allowed(business_id,'inventory_read'));
grant select on duk_staff_contract_test.resources to anon,authenticated,service_role;

create table duk_staff_contract_test.actions(
 id bigint generated always as identity primary key,
 business_id uuid not null references public.businesses(id),
 permission_key text not null,
 actor_user uuid,
 created_at timestamptz not null default now()
);
alter table duk_staff_contract_test.actions enable row level security;
create policy staff_contract_action_write on duk_staff_contract_test.actions
 for insert to anon,authenticated with check(duk_staff_contract_test.allowed(business_id,permission_key));
grant insert,select on duk_staff_contract_test.actions to anon,authenticated,service_role;
grant usage,select on sequence duk_staff_contract_test.actions_id_seq to anon,authenticated,service_role;

create or replace function duk_staff_contract_test.record_action(p_business_id uuid,p_permission text)
returns void language plpgsql
set search_path=pg_catalog,auth,duk_staff_contract_test
as $fn$
begin
 if not duk_staff_contract_test.allowed(p_business_id,p_permission) then
  raise exception 'Staff contract permission denied' using errcode='42501';
 end if;
 insert into duk_staff_contract_test.actions(business_id,permission_key,actor_user)
 values(p_business_id,p_permission,auth.uid());
end;
$fn$;
revoke all on function duk_staff_contract_test.record_action(uuid,text) from public;
grant execute on function duk_staff_contract_test.record_action(uuid,text) to anon,authenticated,service_role;

-- Owner: full control of own business, never the other tenant.
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
do $owner$
begin
 if (select count(*) from duk_staff_contract_test.resources where business_id='22222222-2222-4222-8222-222222222222')<>1
 or (select count(*) from duk_staff_contract_test.resources where business_id='44444444-4444-4444-8444-444444444444')<>0 then
  raise exception 'Owner read scope is not restricted to their business';
 end if;
 perform duk_staff_contract_test.record_action('22222222-2222-4222-8222-222222222222','membership_admin');
 perform duk_staff_contract_test.record_action('22222222-2222-4222-8222-222222222222','purchasing_write');
end
$owner$;

-- Manager: authorized operational staff, but cannot administer memberships.
select set_config('request.jwt.claim.sub','55555555-5555-4555-8555-555555555555',false);
do $manager$
begin
 if (select count(*) from duk_staff_contract_test.resources where business_id='22222222-2222-4222-8222-222222222222')<>1
 or (select count(*) from duk_staff_contract_test.resources where business_id='44444444-4444-4444-8444-444444444444')<>0 then
  raise exception 'Manager read scope crossed tenant boundary';
 end if;
 perform duk_staff_contract_test.record_action('22222222-2222-4222-8222-222222222222','inventory_write');
 perform duk_staff_contract_test.record_action('22222222-2222-4222-8222-222222222222','sales_write');
 perform duk_staff_contract_test.record_action('22222222-2222-4222-8222-222222222222','purchasing_write');
 begin
  perform duk_staff_contract_test.record_action('22222222-2222-4222-8222-222222222222','membership_admin');
  raise exception 'Manager unexpectedly administered memberships';
 exception when insufficient_privilege then null;
 end;
 begin
  perform duk_staff_contract_test.record_action('44444444-4444-4444-8444-444444444444','inventory_write');
  raise exception 'Manager wrote to a foreign business';
 exception when insufficient_privilege then null;
 end;
end
$manager$;

-- Operator: stock and sales work, but no purchasing or collections privileges.
select set_config('request.jwt.claim.sub','66666666-6666-4666-8666-666666666666',false);
do $operator$
begin
 if (select count(*) from duk_staff_contract_test.resources where business_id='22222222-2222-4222-8222-222222222222')<>1 then
  raise exception 'Operator should read own business inventory';
 end if;
 perform duk_staff_contract_test.record_action('22222222-2222-4222-8222-222222222222','inventory_write');
 perform duk_staff_contract_test.record_action('22222222-2222-4222-8222-222222222222','sales_write');
 begin
  perform duk_staff_contract_test.record_action('22222222-2222-4222-8222-222222222222','purchasing_write');
  raise exception 'Operator unexpectedly posted a purchase';
 exception when insufficient_privilege then null;
 end;
 if duk_staff_contract_test.allowed('22222222-2222-4222-8222-222222222222','collections_read') then
  raise exception 'Operator unexpectedly read collections';
 end if;
end
$operator$;

-- Viewer: read-only inventory/sales/collections; every write is denied.
select set_config('request.jwt.claim.sub','77777777-7777-4777-8777-777777777777',false);
do $viewer$
begin
 if (select count(*) from duk_staff_contract_test.resources where business_id='22222222-2222-4222-8222-222222222222')<>1 then
  raise exception 'Viewer should read own business inventory';
 end if;
 if not duk_staff_contract_test.allowed('22222222-2222-4222-8222-222222222222','inventory_read') then
  raise exception 'Viewer read permission unexpectedly absent';
 end if;
 begin
  perform duk_staff_contract_test.record_action('22222222-2222-4222-8222-222222222222','inventory_write');
  raise exception 'Viewer unexpectedly wrote inventory';
 exception when insufficient_privilege then null;
 end;
end
$viewer$;

-- Revoked membership and foreign owner: no membership-derived access.
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
do $foreign$
begin
 if exists(select 1 from duk_staff_contract_test.resources where business_id='22222222-2222-4222-8222-222222222222') then
  raise exception 'Foreign owner or revoked member read Owner A resources';
 end if;
 begin
  perform duk_staff_contract_test.record_action('22222222-2222-4222-8222-222222222222','inventory_write');
  raise exception 'Foreign owner or revoked member wrote Owner A resources';
 exception when insufficient_privilege then null;
 end;
end
$foreign$;
reset role;

-- Anonymous: no identity, no read, no write RPC.
set role anon;
select set_config('request.jwt.claim.sub','',false);
do $anonymous$
begin
 if exists(select 1 from duk_staff_contract_test.resources) then
  raise exception 'Anonymous role read private business resources';
 end if;
 begin
  perform duk_staff_contract_test.record_action('22222222-2222-4222-8222-222222222222','inventory_write');
  raise exception 'Anonymous role invoked a write action';
 exception when insufficient_privilege then null;
 end;
end
$anonymous$;
reset role;

-- Service role: explicit trusted backend bypass; never a browser/staff credential.
set role service_role;
select set_config('request.jwt.claim.sub','',false);
do $service$
begin
 if (select count(*) from duk_staff_contract_test.resources)<>2 then
  raise exception 'Service role bypass behavior changed; trusted backend fixture expected both tenants';
 end if;
 perform duk_staff_contract_test.record_action('22222222-2222-4222-8222-222222222222','inventory_write');
end
$service$;
reset role;
rollback;
