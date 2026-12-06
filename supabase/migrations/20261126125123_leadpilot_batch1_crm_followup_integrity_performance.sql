-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261126125123
-- Original migration name: leadpilot_batch1_crm_followup_integrity_performance

create index if not exists leadpilot_leads_business_created_idx on public.leads(business_id,created_at desc);
create index if not exists leadpilot_leads_business_status_idx on public.leads(business_id,status,created_at desc);
create index if not exists leadpilot_followups_due_idx on public.leadpilot_followups(business_id,due_at) where completed_at is null;
create index if not exists leadpilot_notifications_unread_idx on public.leadpilot_notifications(business_id,created_at desc) where read_at is null;
create index if not exists leadpilot_campaign_drafts_updated_idx on public.leadpilot_campaign_drafts(business_id,updated_at desc);
create index if not exists leadpilot_content_drafts_updated_idx on public.leadpilot_content_drafts(business_id,updated_at desc);
create index if not exists leadpilot_signals_pending_idx on public.ai_discovery_signals(business_id,created_at desc) where verification_status='pending';
create index if not exists leadpilot_discovery_jobs_due_idx on public.ai_discovery_jobs(status,scheduled_at) where status='queued';
create index if not exists leadpilot_discovery_runs_business_idx on public.ai_discovery_runs(business_id,created_at desc);
create or replace function public.leadpilot_set_updated_at()
returns trigger language plpgsql set search_path=public,pg_temp as $$ begin new.updated_at=now(); return new; end $$;
drop trigger if exists leadpilot_campaign_drafts_updated_at on public.leadpilot_campaign_drafts;
create trigger leadpilot_campaign_drafts_updated_at before update on public.leadpilot_campaign_drafts for each row execute function public.leadpilot_set_updated_at();
drop trigger if exists leadpilot_content_drafts_updated_at on public.leadpilot_content_drafts;
create trigger leadpilot_content_drafts_updated_at before update on public.leadpilot_content_drafts for each row execute function public.leadpilot_set_updated_at();
create or replace function public.leadpilot_followup_integrity()
returns trigger language plpgsql set search_path=public,pg_temp as $$
declare lead_business uuid;
begin
 if new.lead_id is not null then
  select business_id into lead_business from public.leads where id=new.lead_id;
  if lead_business is null or lead_business<>new.business_id then raise exception 'Follow-up lead must belong to the same business'; end if;
 end if;
 if new.completed_at is not null and old.completed_at is null then new.completed_at=coalesce(new.completed_at,now()); end if;
 return new;
end $$;
drop trigger if exists leadpilot_followup_integrity_trigger on public.leadpilot_followups;
create trigger leadpilot_followup_integrity_trigger before insert or update on public.leadpilot_followups for each row execute function public.leadpilot_followup_integrity();

