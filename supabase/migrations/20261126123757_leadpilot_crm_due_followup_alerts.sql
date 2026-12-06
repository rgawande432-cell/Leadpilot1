-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261126123757
-- Original migration name: leadpilot_crm_due_followup_alerts

create unique index if not exists leadpilot_notifications_lead_unique on public.leadpilot_notifications(lead_id,notification_type) where lead_id is not null;
create or replace function public.create_due_followup_notifications()
returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare n1 integer; n2 integer;
begin
 insert into public.leadpilot_notifications(business_id,followup_id,notification_type,title,message)
 select f.business_id,f.id,'followup_due','Follow-up reminder due',f.lead_reference||' · '||coalesce(f.note,'Reminder')||' · Due: '||to_char(f.due_at,'YYYY-MM-DD HH24:MI')
 from public.leadpilot_followups f where f.due_at<=now() and f.completed_at is null
 on conflict (followup_id,notification_type) where followup_id is not null do nothing;
 get diagnostics n1=row_count;
 insert into public.leadpilot_notifications(business_id,lead_id,notification_type,title,message)
 select l.business_id,l.id,'crm_followup_due','CRM follow-up due',coalesce(l.name,'Lead')||' · '||coalesce(l.intent_summary,l.message,'Follow-up')||' · Due: '||to_char(l.followup_at,'YYYY-MM-DD HH24:MI')
 from public.leads l where l.followup_at<=now() and l.followup_at is not null and coalesce(l.status,'') not in ('Won','Lost')
 on conflict (lead_id,notification_type) where lead_id is not null do nothing;
 get diagnostics n2=row_count;
 return coalesce(n1,0)+coalesce(n2,0);
end $$;

