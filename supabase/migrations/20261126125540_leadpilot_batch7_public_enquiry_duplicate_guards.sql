-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261126125540
-- Original migration name: leadpilot_batch7_public_enquiry_duplicate_guards

create unique index if not exists leadpilot_leads_phone_normalized_unique on public.leads(business_id,(regexp_replace(coalesce(phone,''),'[^0-9]','','g'))) where phone is not null and length(regexp_replace(coalesce(phone,''),'[^0-9]','','g'))>=7;
create unique index if not exists leadpilot_leads_email_normalized_unique on public.leads(business_id,(lower(btrim(email)))) where email is not null and btrim(email)<>'';
create or replace function public.leadpilot_public_enquiry_duplicate(p_business_id uuid,p_phone text,p_email text)
returns boolean language plpgsql security definer set search_path=public,pg_temp as $$
declare p text:=regexp_replace(coalesce(p_phone,''),'[^0-9]','','g'); e text:=lower(btrim(coalesce(p_email,'')));
begin
 perform pg_advisory_xact_lock(hashtextextended(p_business_id::text||':'||coalesce(nullif(p,'') ,e),0));
 return exists(select 1 from public.leads where business_id=p_business_id and ((length(p)>=7 and regexp_replace(coalesce(phone,''),'[^0-9]','','g')=p) or (e<>'' and lower(btrim(coalesce(email,'')))=e)));
end $$;
revoke all on function public.leadpilot_public_enquiry_duplicate(uuid,text,text) from public,anon,authenticated;
grant execute on function public.leadpilot_public_enquiry_duplicate(uuid,text,text) to service_role;

