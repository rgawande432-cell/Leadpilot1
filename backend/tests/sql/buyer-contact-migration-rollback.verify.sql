do $verify$
begin
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='leads' and column_name in ('preferred_contact_method','contact_verified_at','contact_verification_method','contact_verification_note','contact_verified_by')) then
    raise exception 'CRM contact columns remain after rollback';
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='urbanleads_buyer_requests' and column_name='preferred_contact_method') then
    raise exception 'Buyer request preference column remains after rollback';
  end if;
  if to_regprocedure('public.sync_buyer_request_contact_preference_to_leads()') is not null
     or to_regprocedure('public.mark_buyer_request_lead_contact_verified(uuid,text,text)') is not null
     or to_regprocedure('private.mark_buyer_request_lead_contact_verified(uuid,text,text)') is not null
     or to_regprocedure('public.guard_buyer_request_contact_verification_fields()') is not null then
    raise exception 'Contact workflow functions remain after rollback';
  end if;
  if not exists (select 1 from pg_proc where oid='public.match_pending_urbanleads_buyer_requests(integer)'::regprocedure) then
    raise exception 'Pending matcher was lost during rollback';
  end if;
  if pg_get_functiondef('public.match_pending_urbanleads_buyer_requests(integer)'::regprocedure) like '%preferred_contact_method%' then
    raise exception 'Pending matcher still references #225 contact preference';
  end if;
end
$verify$;
