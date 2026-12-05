-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261126123747
-- Original migration name: leadpilot_due_followup_notification_scheduler

alter table public.leadpilot_notifications add column if not exists followup_id uuid references public.leadpilot_followups(id) on delete cascade;
create unique index if not exists leadpilot_notifications_followup_unique on public.leadpilot_notifications(followup_id,notification_type) where followup_id is not null;
create or replace function public.create_due_followup_notifications()
returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare n integer;
begin
 insert into public.leadpilot_notifications(business_id,followup_id,notification_type,title,message)
 select f.business_id,f.id,'followup_due','Follow-up reminder due',f.lead_reference||' · '||coalesce(f.note,'Reminder')||' · Due: '||to_char(f.due_at,'YYYY-MM-DD HH24:MI')
 from public.leadpilot_followups f
 where f.due_at<=now() and f.completed_at is null
 on conflict (followup_id,notification_type) where followup_id is not null do nothing;
 get diagnostics n=row_count;
 return n;
end $$;
revoke all on function public.create_due_followup_notifications() from public,anon,authenticated;
select cron.schedule('leadpilot-followup-reminders','*/15 * * * *','select public.create_due_followup_notifications();');

