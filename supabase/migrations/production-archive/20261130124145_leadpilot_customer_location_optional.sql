-- Exact SQL archived from production supabase_migrations.schema_migrations.
-- This is the authoritative archival copy; do not replay against production.
-- Original version: 20261130124145
-- Original migration name: leadpilot_customer_location_optional

alter table public.leads add column if not exists customer_location text;
do $$ begin
 if not exists (select 1 from pg_constraint where conname='leads_customer_location_length' and conrelid='public.leads'::regclass) then
  alter table public.leads add constraint leads_customer_location_length check (customer_location is null or length(customer_location) <= 160);
 end if;
end $$;
