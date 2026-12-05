-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261128174911
-- Original migration name: auto_activate_discovery_for_new_businesses

create or replace function public.auto_activate_discovery_for_business()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  business_text text;
  default_goal text;
  terms text[];
begin
  business_text := lower(coalesce(new.business_type,'') || ' ' || coalesce(new.niche,''));
  default_goal := case
    when business_text like '%shop%' or business_text like '%store%' or business_text like '%retail%' or business_text like '%product%' then 'sales'
    when business_text like '%service%' or business_text like '%marketing%' or business_text like '%agency%' then 'leads'
    else 'enquiries'
  end;
  select array_agg(distinct trim(term))
    into terms
  from unnest(array_cat(
    array[nullif(trim(new.niche),''), nullif(trim(new.business_type),'')],
    coalesce(new.services,array[]::text[])
  )) as t(term)
  where term is not null and length(trim(term)) >= 3;
  insert into public.ai_discovery_configs(
    business_id, goal, area, status, scan_interval_hours, keywords, sources, activated_at, updated_at
  ) values (
    new.id, default_goal, coalesce(nullif(trim(new.location),''),'India'), 'active', 4,
    coalesce(terms,array[]::text[]), array[]::text[], now(), now()
  )
  on conflict (business_id) do nothing;
  return new;
end;
$$;

drop trigger if exists businesses_auto_discovery on public.businesses;
create trigger businesses_auto_discovery
after insert on public.businesses
for each row execute function public.auto_activate_discovery_for_business();

insert into public.ai_discovery_configs(
  business_id, goal, area, status, scan_interval_hours, keywords, sources, activated_at, updated_at
)
select b.id,
  case
    when lower(coalesce(b.business_type,'') || ' ' || coalesce(b.niche,'')) like '%shop%'
      or lower(coalesce(b.business_type,'') || ' ' || coalesce(b.niche,'')) like '%store%'
      or lower(coalesce(b.business_type,'') || ' ' || coalesce(b.niche,'')) like '%retail%'
      or lower(coalesce(b.business_type,'') || ' ' || coalesce(b.niche,'')) like '%product%' then 'sales'
    when lower(coalesce(b.business_type,'') || ' ' || coalesce(b.niche,'')) like '%service%'
      or lower(coalesce(b.business_type,'') || ' ' || coalesce(b.niche,'')) like '%marketing%'
      or lower(coalesce(b.business_type,'') || ' ' || coalesce(b.niche,'')) like '%agency%' then 'leads'
    else 'enquiries'
  end,
  coalesce(nullif(trim(b.location),''),'India'),
  'active', 4,
  array(select distinct trim(term) from unnest(array_cat(array[nullif(trim(b.niche),''),nullif(trim(b.business_type),'')],coalesce(b.services,array[]::text[]))) as t(term) where term is not null and length(trim(term))>=3),
  array[]::text[], now(), now()
from public.businesses b
where not exists(select 1 from public.ai_discovery_configs c where c.business_id=b.id)
on conflict (business_id) do nothing;
