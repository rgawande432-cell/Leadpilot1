-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261126125223
-- Original migration name: leadpilot_batch3_verified_signal_conversion

create unique index if not exists leadpilot_verified_signal_lead_dedupe on public.leads(business_id,evidence_url) where source='Verified Public Intent' and evidence_url is not null;
create or replace function public.convert_verified_intent_signal_to_lead(p_signal_id uuid)
returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare s public.ai_discovery_signals%rowtype; b_owner uuid; existing_id uuid; new_id uuid; candidate_title text;
begin
 select * into s from public.ai_discovery_signals where id=p_signal_id;
 if not found then raise exception 'Intent signal not found'; end if;
 select owner_user_id into b_owner from public.businesses where id=s.business_id;
 if b_owner is distinct from auth.uid() then raise exception 'Business access denied'; end if;
 if s.verification_status<>'verified' then raise exception 'Only verified signals can be converted'; end if;
 if s.source_url is null or s.source_url !~* '^https?://' then raise exception 'Signal has no valid source URL'; end if;
 select id into existing_id from public.leads where business_id=s.business_id and source='Verified Public Intent' and evidence_url=s.source_url limit 1;
 if existing_id is not null then return existing_id; end if;
 candidate_title=left(coalesce(nullif(split_part(s.evidence,' — ',1),''), 'Public intent prospect'),120);
 insert into public.leads(business_id,name,message,source,status,score,evidence_url,intent_summary,qualification_status,qualification_notes)
 values(s.business_id,candidate_title,left(coalesce(s.evidence,'Verified public intent signal'),2000),'Verified Public Intent','New',greatest(0,least(100,coalesce(s.score,0))),s.source_url,left(coalesce(s.evidence,'Verified public intent signal'),500),'Needs contact verification','Converted from verified public intent evidence. Contact details are not present and no contact data was fabricated.')
 returning id into new_id;
 return new_id;
end $$;
revoke all on function public.convert_verified_intent_signal_to_lead(uuid) from public,anon;
grant execute on function public.convert_verified_intent_signal_to_lead(uuid) to authenticated;

