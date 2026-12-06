-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261128175922
-- Original migration name: extend_engine_health_with_source_health

create or replace function public.leadpilot_engine_health(p_business_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
 owner_id uuid;
 active_cfg integer;
 pending_jobs integer;
 completed_runs integer;
 failed_jobs integer;
 lead_count integer;
 signal_pending integer;
 signal_verified integer;
 signal_rejected integer;
 prospect_count integer;
 cron_info jsonb;
 source_info jsonb;
 latest_info jsonb;
begin
 select owner_user_id into owner_id from public.businesses where id=p_business_id;
 if owner_id is distinct from auth.uid() then raise exception 'Business access denied'; end if;
 select count(*) into active_cfg from public.ai_discovery_configs where business_id=p_business_id and status='active';
 select count(*) into pending_jobs from public.ai_discovery_jobs where business_id=p_business_id and status='queued';
 select count(*) into completed_runs from public.ai_discovery_runs where business_id=p_business_id and status='completed';
 select count(*) into failed_jobs from public.ai_discovery_jobs where business_id=p_business_id and status='failed';
 select count(*) into lead_count from public.leads where business_id=p_business_id;
 select count(*) into signal_pending from public.ai_discovery_signals where business_id=p_business_id and verification_status='pending';
 select count(*) into signal_verified from public.ai_discovery_signals where business_id=p_business_id and verification_status='verified';
 select count(*) into signal_rejected from public.ai_discovery_signals where business_id=p_business_id and verification_status='rejected';
 select count(*) into prospect_count from public.leadpilot_public_prospects where business_id=p_business_id;
 select coalesce(jsonb_agg(jsonb_build_object('jobname',jobname,'schedule',schedule,'active',active) order by jobname),'[]'::jsonb)
   into cron_info from cron.job where jobname like 'leadpilot-%';
 select coalesce(jsonb_agg(jsonb_build_object('source_key',source_key,'status',status,'last_checked_at',last_checked_at,'last_success_at',last_success_at,'consecutive_failures',consecutive_failures,'notes',notes) order by source_key),'[]'::jsonb)
   into source_info from public.ai_discovery_source_health where business_id=p_business_id;
 select jsonb_build_object('status',status,'started_at',started_at,'completed_at',completed_at,'signals_found',signals_found,'leads_created',leads_created,'source_name',source_name,'error_summary',error_summary)
   into latest_info from public.ai_discovery_runs where business_id=p_business_id order by created_at desc limit 1;
 return jsonb_build_object('checked_at',now(),'business_id',p_business_id,'active_discovery_configs',active_cfg,'queued_jobs',pending_jobs,'failed_jobs',failed_jobs,'completed_runs',completed_runs,'crm_leads',lead_count,'pending_signals',signal_pending,'verified_signals',signal_verified,'rejected_signals',signal_rejected,'public_prospects',prospect_count,'cron_jobs',cron_info,'source_health',source_info,'latest_run',latest_info);
end
$$;
