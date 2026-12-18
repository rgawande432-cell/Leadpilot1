\\set ON_ERROR_STOP on
insert into public.ai_discovery_signals(business_id,source_url,evidence,location_evidence)
values(gen_random_uuid(),'https://example.test/post','Need a contractor in Pune', '[{"city":"Pune","state":"Maharashtra","evidence":"source_text_exact_city"}]'::jsonb);
insert into public.leadpilot_public_prospects(business_id,source_url,title,location_evidence)
values(gen_random_uuid(),'https://example.test/post','Contractor request','[{"city":"Pune","state":"Maharashtra","evidence":"source_text_exact_city"}]'::jsonb);
do $$
begin
  if (select jsonb_array_length(location_evidence) from public.ai_discovery_signals limit 1) <> 1 then
    raise exception 'Signal locality evidence was not persisted as an array';
  end if;
  if (select location_evidence->0->>'city' from public.leadpilot_public_prospects limit 1) <> 'Pune' then
    raise exception 'Prospect locality evidence was not persisted';
  end if;
  if (select jsonb_typeof(location_evidence) from public.ai_discovery_signals limit 1) <> 'array' then
    raise exception 'Signal locality evidence must be a JSON array';
  end if;
end $$;
