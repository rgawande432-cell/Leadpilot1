-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261126125301
-- Original migration name: leadpilot_batch3_verified_intent_prospect_table

create table if not exists public.leadpilot_public_prospects (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 signal_id uuid not null references public.ai_discovery_signals(id) on delete cascade,
 title text not null,
 source_url text not null,
 evidence_summary text not null,
 score integer not null default 0 check(score between 0 and 100),
 status text not null default 'needs_contact_verification' check(status in ('needs_contact_verification','contact_verified','dismissed')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(business_id,signal_id)
);
alter table public.leadpilot_public_prospects enable row level security;
drop policy if exists "Owner manages public prospects" on public.leadpilot_public_prospects;
create policy "Owner manages public prospects" on public.leadpilot_public_prospects for all to authenticated using (exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=auth.uid())) with check (exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=auth.uid()));
drop index if exists public.leadpilot_verified_signal_lead_dedupe;
drop function if exists public.convert_verified_intent_signal_to_lead(uuid);
create or replace function public.save_verified_intent_as_prospect(p_signal_id uuid)
returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare s public.ai_discovery_signals%rowtype; b_owner uuid; prospect_id uuid; title text;
begin
 select * into s from public.ai_discovery_signals where id=p_signal_id;
 if not found then raise exception 'Intent signal not found'; end if;
 select owner_user_id into b_owner from public.businesses where id=s.business_id;
 if b_owner is distinct from auth.uid() then raise exception 'Business access denied'; end if;
 if s.verification_status<>'verified' then raise exception 'Only verified signals can be saved as prospects'; end if;
 if s.source_url is null or s.source_url !~* '^https?://' then raise exception 'Signal has no valid source URL'; end if;
 title=left(coalesce(nullif(split_part(s.evidence,' — ',1),''),'Public intent opportunity'),160);
 insert into public.leadpilot_public_prospects(business_id,signal_id,title,source_url,evidence_summary,score)
 values(s.business_id,s.id,title,s.source_url,left(coalesce(s.evidence,'Verified public intent signal'),1000),greatest(0,least(100,coalesce(s.score,0))))
 on conflict(business_id,signal_id) do update set updated_at=now() returning id into prospect_id;
 return prospect_id;
end $$;
revoke all on function public.save_verified_intent_as_prospect(uuid) from public,anon;
grant execute on function public.save_verified_intent_as_prospect(uuid) to authenticated;
create index if not exists leadpilot_public_prospects_business_idx on public.leadpilot_public_prospects(business_id,created_at desc);

