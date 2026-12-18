do $$
begin
  if (select count(*) from public.ai_discovery_configs where status='active' and scan_interval_minutes=5) <> 1 then
    raise exception 'Active discovery configs were not moved to the five-minute cadence';
  end if;
  if (select count(*) from public.ai_discovery_configs where status='paused' and scan_interval_minutes=60) <> 1 then
    raise exception 'Paused discovery config cadence was unexpectedly changed';
  end if;
  if (select column_default from information_schema.columns
      where table_schema='public' and table_name='ai_discovery_configs' and column_name='scan_interval_minutes') not like '%5%' then
    raise exception 'New discovery configs must default to five minutes';
  end if;
end $$;
