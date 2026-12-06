-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261126124113
-- Original migration name: leadpilot_atomic_intake_rate_limit

create or replace function public.leadpilot_check_intake_rate(p_business_id uuid,p_contact_hash text,p_limit integer default 5,p_window_minutes integer default 15)
returns boolean language plpgsql security definer set search_path=public,pg_temp as $$
declare n integer;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_business_id::text||':'||p_contact_hash,0));
 select count(*) into n from public.leadpilot_intake_rate_limits
 where business_id=p_business_id and contact_hash=p_contact_hash and created_at>now()-make_interval(mins=>p_window_minutes);
 if n>=p_limit then return false; end if;
 insert into public.leadpilot_intake_rate_limits(business_id,contact_hash) values(p_business_id,p_contact_hash);
 return true;
end $$;
revoke all on function public.leadpilot_check_intake_rate(uuid,text,integer,integer) from public,anon,authenticated;

