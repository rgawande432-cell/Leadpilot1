-- Optional customer area from the public enquiry form.
alter table public.leads add column if not exists customer_location text;
do $$ begin
 if not exists (select 1 from pg_constraint where conname='leads_customer_location_length' and conrelid='public.leads'::regclass) then
  alter table public.leads add constraint leads_customer_location_length check (customer_location is null or length(customer_location) <= 160);
 end if;
end $$;
