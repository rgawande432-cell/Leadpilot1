-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261130151045
-- Original migration name: urbanleads_growth_opportunity_upsert_rpc

create or replace function public.upsert_leadpilot_growth_opportunity(
 p_business_id uuid,p_run_id uuid,p_fingerprint text,p_theme text,p_title text,p_summary text,p_quality_score integer,p_signal_count integer,p_evidence_urls jsonb,p_recommended_action text
) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare v_id uuid;
begin
 insert into public.leadpilot_growth_opportunities(business_id,run_id,fingerprint,theme,title,summary,quality_score,signal_count,evidence_urls,recommended_action,status,last_seen_at)
 values(p_business_id,p_run_id,p_fingerprint,p_theme,p_title,p_summary,greatest(0,least(100,p_quality_score)),greatest(0,p_signal_count),coalesce(p_evidence_urls,'[]'::jsonb),p_recommended_action,'new',now())
 on conflict(fingerprint) do update set
  run_id=excluded.run_id,
  summary=excluded.summary,
  quality_score=greatest(public.leadpilot_growth_opportunities.quality_score,excluded.quality_score),
  signal_count=greatest(public.leadpilot_growth_opportunities.signal_count,excluded.signal_count),
  evidence_urls=(select coalesce(jsonb_agg(e), '[]'::jsonb) from (select distinct e from jsonb_array_elements(coalesce(public.leadpilot_growth_opportunities.evidence_urls,'[]'::jsonb)||coalesce(excluded.evidence_urls,'[]'::jsonb)) e limit 8) q),
  recommended_action=excluded.recommended_action,
  last_seen_at=now(),
  updated_at=now()
 returning id into v_id;
 return v_id;
end $$;
revoke all on function public.upsert_leadpilot_growth_opportunity(uuid,uuid,text,text,text,text,integer,integer,jsonb,text) from public,anon,authenticated;
grant execute on function public.upsert_leadpilot_growth_opportunity(uuid,uuid,text,text,text,text,integer,integer,jsonb,text) to service_role;
