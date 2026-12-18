-- Prevent B2B-only agency configurations from consuming B2C discovery capacity.
-- Existing configs and historical jobs are preserved; only future enqueue paths are guarded.

create or replace function public.enqueue_due_discovery_scans()
returns integer
language plpgsql
set search_path to 'public'
as $function$
declare
  n integer;
begin
  insert into public.ai_discovery_jobs
    (business_id, config_id, job_type, status, priority, scheduled_at, metadata)
  select
    c.business_id,
    c.id,
    'discovery_scan',
    'queued',
    50,
    now(),
    jsonb_build_object(
      'goal', c.goal,
      'area', c.area,
      'keywords', c.keywords,
      'scan_interval_hours', c.scan_interval_hours,
      'scan_interval_minutes', c.scan_interval_minutes
    )
  from public.ai_discovery_configs c
  join public.businesses b on b.id = c.business_id
  where c.status = 'active'
    and not (
      lower(
        coalesce(b.business_type, '') || ' ' ||
        coalesce(b.niche, '') || ' ' ||
        coalesce(array_to_string(b.services, ' '), '') || ' ' ||
        coalesce(array_to_string(c.keywords, ' '), '')
      ) ~ '(digital[ -]?marketing|marketing agency|social media marketing|seo agency|lead generation agency|advertising agency)'
    )
    and not exists (
      select 1
      from public.ai_discovery_jobs j
      where j.business_id = c.business_id
        and j.job_type = 'discovery_scan'
        and j.status in ('queued', 'running')
        and j.created_at > now() - interval '2 hours'
    )
    and not exists (
      select 1
      from public.ai_discovery_runs r
      where r.business_id = c.business_id
        and r.created_at > now() - make_interval(mins => c.scan_interval_minutes)
    );

  get diagnostics n = row_count;
  return n;
end
$function$;

create or replace function public.enqueue_discovery_scan(p_business_id uuid)
returns uuid
language plpgsql
set search_path to 'public'
as $function$
declare
  cfg public.ai_discovery_configs;
  jid uuid;
begin
  select * into cfg
  from public.ai_discovery_configs
  where business_id = p_business_id
    and status = 'active';

  if not found then
    raise exception 'No active discovery configuration';
  end if;

  if not exists (
    select 1 from public.businesses b
    where b.id = p_business_id
      and b.owner_user_id = (select auth.uid())
  ) then
    raise exception 'Not authorized';
  end if;

  if exists (
    select 1
    from public.businesses b
    where b.id = p_business_id
      and lower(
        coalesce(b.business_type, '') || ' ' ||
        coalesce(b.niche, '') || ' ' ||
        coalesce(array_to_string(b.services, ' '), '') || ' ' ||
        coalesce(array_to_string(cfg.keywords, ' '), '')
      ) ~ '(digital[ -]?marketing|marketing agency|social media marketing|seo agency|lead generation agency|advertising agency)'
  ) then
    raise exception 'B2B service categories are excluded from consumer discovery';
  end if;

  if exists (
    select 1
    from public.ai_discovery_jobs j
    where j.business_id = p_business_id
      and j.job_type = 'discovery_scan'
      and j.status in ('queued', 'running')
      and j.created_at > now() - interval '2 hours'
  ) then
    raise exception 'A scan is already queued or running recently';
  end if;

  insert into public.ai_discovery_jobs
    (business_id, config_id, job_type, status, priority, scheduled_at, metadata)
  values
    (p_business_id, cfg.id, 'discovery_scan', 'queued', 75, now(),
     jsonb_build_object(
       'goal', cfg.goal,
       'area', cfg.area,
       'keywords', cfg.keywords,
       'scan_interval_hours', cfg.scan_interval_hours
     ))
  returning id into jid;

  return jid;
end
$function$;
