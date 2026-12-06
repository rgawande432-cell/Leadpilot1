-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261126130205
-- Original migration name: leadpilot_lead_status_notification_upsert_fix

create or replace function public.notify_business_lead_status_change()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if new.status is distinct from old.status then
  insert into public.leadpilot_notifications(business_id,lead_id,notification_type,title,message)
  values(new.business_id,new.id,'lead_status_changed','Lead status updated',coalesce(new.name,'Lead')||' changed from '||coalesce(old.status,'Unknown')||' to '||coalesce(new.status,'Unknown'))
  on conflict (lead_id,notification_type) where lead_id is not null do update set title=excluded.title,message=excluded.message,created_at=now(),read_at=null;
 end if;
 return new;
end $$;

