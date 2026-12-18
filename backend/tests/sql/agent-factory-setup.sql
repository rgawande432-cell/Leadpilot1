-- Isolated Agent Factory migration test fixture. Never run against production.
create extension if not exists pgcrypto;
create role anon;
create role authenticated;
create role service_role;
create schema auth;
create table auth.users (id uuid primary key);
create table public.businesses (id uuid primary key, owner_user_id uuid not null);
