-- Exact SQL archived from production supabase_migrations.schema_migrations.
-- This is the authoritative archival copy; do not replay against production.
-- Original version: 20261126130156
-- Original migration name: leadpilot_prospect_notification_trigger_security_fix

create or replace function public.leadpilot_public_prospect_notifications()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if tg_op='INSERT' then
  insert into public.leadpilot_notifications(business_id,prospect_id,notification_type,title,message)
  values(new.business_id,new.id,'public_prospect_added','Verified public prospect saved',new.title||' · Contact details not yet verified')
  on conflict (prospect_id,notification_type) where prospect_id is not null do nothing;
 elsif tg_op='UPDATE' and new.status is distinct from old.status then
  insert into public.leadpilot_notifications(business_id,prospect_id,notification_type,title,message)
  values(new.business_id,new.id,'public_prospect_status','Prospect status updated',new.title||' · '||new.status)
  on conflict (prospect_id,notification_type) where prospect_id is not null do update set title=excluded.title,message=excluded.message,created_at=now(),read_at=null;
 end if;
 return new;
end $$;
revoke all on function public.leadpilot_public_prospect_notifications() from public,anon,authenticated;

