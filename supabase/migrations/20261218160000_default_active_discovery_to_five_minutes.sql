-- Honor the requested five-minute discovery cycle for active configurations.
-- Queue/provider limits and cooldowns still govern actual execution; this is not a lead guarantee.
alter table public.ai_discovery_configs
  alter column scan_interval_minutes set default 5;

update public.ai_discovery_configs
set scan_interval_minutes = 5,
    scan_interval_hours = 1,
    updated_at = now()
where status = 'active'
  and scan_interval_minutes is distinct from 5;
