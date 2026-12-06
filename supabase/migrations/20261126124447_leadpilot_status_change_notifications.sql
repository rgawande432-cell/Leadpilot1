-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261126124447
-- Original migration name: leadpilot_status_change_notifications

create or replace function public.notify_business_lead_status_change()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if new.status is distinct from old.status then
  insert into public.leadpilot_notifications(business_id,lead_id,notification_type,title,message)
  values(new.business_id,new.id,'lead_status_changed','Lead status updated',coalesce(new.name,'Lead')||' changed from '||coalesce(old.status,'Unknown')||' to '||coalesce(new.status,'Unknown'));
 end if;
 return new;
end $$;
drop trigger if exists leadpilot_lead_status_notification on public.leads;
create trigger leadpilot_lead_status_notification after update of status on public.leads for each row execute function public.notify_business_lead_status_change();

