-- Disposable CI fixture only. Never point this script at a shared or production database.
do $$
begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end $$;
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key);
create or replace function auth.uid()
returns uuid language sql stable
set search_path=pg_catalog
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to authenticated, service_role;
grant execute on function auth.uid() to authenticated, service_role;
create table if not exists public.businesses (
  id uuid primary key,
  owner_user_id uuid not null references auth.users(id)
);
insert into auth.users(id) values
 ('11111111-1111-4111-8111-111111111111'),
 ('33333333-3333-4333-8333-333333333333')
on conflict do nothing;
insert into public.businesses(id,owner_user_id) values
 ('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111'),
 ('44444444-4444-4444-8444-444444444444','33333333-3333-4333-8333-333333333333')
on conflict do nothing;
grant usage on schema public to authenticated, service_role;
grant select on public.businesses to authenticated;

-- pgcrypto is installed only in this disposable PostgreSQL fixture.
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
