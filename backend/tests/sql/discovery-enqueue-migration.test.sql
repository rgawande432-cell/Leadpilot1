\set ON_ERROR_STOP on
insert into public.businesses(id,owner_user_id,name,business_type,niche,services) values
 ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','Consumer Construction','Construction','Home construction',array['house building']),
 ('10000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002','Grabclever','Services','Digital marketing',array['SEO agency']),
 ('10000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000003','Consumer Furniture','Retail','Furniture',array['sofa sales']);
insert into public.ai_discovery_configs(id,business_id,goal,area,status,scan_interval_hours,scan_interval_minutes,keywords) values
 ('30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Find household construction buyers','Pune','active',24,1440,array['house construction']),
 ('30000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','Find digital marketing clients','Pune','active',24,1440,array['digital marketing']),
 ('30000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000003','Find furniture buyers','Pune','active',24,1440,array['furniture']);

do $$ declare enqueued integer; begin
  enqueued := public.enqueue_due_discovery_scans();
  if enqueued <> 2 then raise exception 'Expected 2 B2C jobs, got %', enqueued; end if;
  if exists(select 1 from public.ai_discovery_jobs where business_id='10000000-0000-4000-8000-000000000002') then raise exception 'B2B agency was enqueued by scheduler'; end if;
  if not exists(select 1 from public.ai_discovery_jobs where business_id='10000000-0000-4000-8000-000000000001') then raise exception 'Construction consumer config was not enqueued'; end if;
end $$;

-- The scheduler assertion above intentionally queued both eligible B2C configs.
-- Clear only this isolated fixture row so the same owner can exercise the manual path.
delete from public.ai_discovery_jobs where business_id='10000000-0000-4000-8000-000000000003';

select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000003',false);
do $$ declare jid uuid; begin
  jid := public.enqueue_discovery_scan('10000000-0000-4000-8000-000000000003');
  if jid is null or not exists(select 1 from public.ai_discovery_jobs where id=jid and status='queued') then raise exception 'Authorized B2C manual scan was not queued'; end if;
end $$;

select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000002',false);
do $$ begin
  begin
    perform public.enqueue_discovery_scan('10000000-0000-4000-8000-000000000002');
    raise exception 'B2B manual scan unexpectedly succeeded';
  exception when others then
    if sqlerrm not like '%B2B service categories are excluded%' then raise; end if;
  end;
end $$;

select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',false);
do $$ begin
  begin
    perform public.enqueue_discovery_scan('10000000-0000-4000-8000-000000000001');
    raise exception 'Duplicate active scan unexpectedly succeeded';
  exception when others then
    if sqlerrm not like '%already queued or running%' then raise; end if;
  end;
end $$;
