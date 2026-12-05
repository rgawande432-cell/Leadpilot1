-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261126125358
-- Original migration name: leadpilot_batch4_prospect_notifications

alter table public.leadpilot_notifications add column if not exists prospect_id uuid references public.leadpilot_public_prospects(id) on delete cascade;
create unique index if not exists leadpilot_notifications_prospect_unique on public.leadpilot_notifications(prospect_id,notification_type) where prospect_id is not null;
create or replace function public.leadpilot_public_prospect_notifications()
returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if tg_op='INSERT' then
  insert into public.leadpilot_notifications(business_id,prospect_id,notification_type,title,message)
  values(new.business_id,new.id,'public_prospect_added','Verified public prospect saved',new.title||' · Contact details not yet verified')
  on conflict (prospect_id,notification_type) where prospect_id is not null do nothing;
 elsif tg_op='UPDATE' and new.status is distinct from old.status then
  insert into public.leadpilot_notifications(business_id,prospect_id,notification_type,title,message)
  values(new.business_id,new.id,'public_prospect_status','Prospect status updated',new.title||' · '||new.status);
 end if;
 return new;
end $$;
drop trigger if exists leadpilot_public_prospect_notifications_trigger on public.leadpilot_public_prospects;
create trigger leadpilot_public_prospect_notifications_trigger after insert or update of status on public.leadpilot_public_prospects for each row execute function public.leadpilot_public_prospect_notifications();

