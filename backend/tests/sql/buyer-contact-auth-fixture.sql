-- Minimal Supabase Auth/ownership fixture required by the isolated #207 migration tests.
-- Test database only; never applied to production.
create schema if not exists auth;
create table if not exists auth.users (
  id uuid primary key
);
create or replace function auth.uid()
returns uuid
language sql
stable
as $function$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$function$;
alter table public.businesses
  add column if not exists owner_user_id uuid references auth.users(id);
