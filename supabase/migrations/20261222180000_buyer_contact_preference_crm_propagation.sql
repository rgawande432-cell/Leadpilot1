-- Propagate the buyer's explicit contact channel into each matched CRM lead.
-- The request-row lock in the matcher serializes this trigger with background matching:
-- if matching wins, the trigger updates its new leads; if this update wins, the matcher
-- reads the committed preference. No contact channel is inferred from phone/email.

alter table public.leads
  add column if not exists preferred_contact_method text not null default 'no_preference';

alter table public.leads
  alter column preferred_contact_method set default 'no_preference',
  alter column preferred_contact_method set not null;

do $constraint$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'leads_preferred_contact_method_check'
      and conrelid = 'public.leads'::regclass
  ) then
    alter table public.leads
      add constraint leads_preferred_contact_method_check
      check (preferred_contact_method in ('phone_call','whatsapp','email','no_preference'));
  end if;
end
$constraint$;

comment on column public.leads.preferred_contact_method is
'Buyer-selected response channel copied from an explicitly consented UrbanLeads buyer request. No preference is inferred from contact details.';

create or replace function public.sync_buyer_request_contact_preference_to_leads()
returns trigger
language plpgsql
security invoker
set search_path = public
as $function$
begin
  if new.preferred_contact_method is distinct from old.preferred_contact_method then
    update public.leads l
       set preferred_contact_method = new.preferred_contact_method
      from public.urbanleads_buyer_request_matches m
     where m.request_id = new.id
       and m.lead_id = l.id;
  end if;
  return new;
end;
$function$;

drop trigger if exists urbanleads_sync_buyer_contact_preference on public.urbanleads_buyer_requests;
create trigger urbanleads_sync_buyer_contact_preference
after update of preferred_contact_method on public.urbanleads_buyer_requests
for each row execute function public.sync_buyer_request_contact_preference_to_leads();

revoke all on function public.sync_buyer_request_contact_preference_to_leads() from public, anon, authenticated;
grant execute on function public.sync_buyer_request_contact_preference_to_leads() to service_role;

-- Backfill any already matched requests on this branch before the feature is released.
update public.leads l
   set preferred_contact_method = r.preferred_contact_method
  from public.urbanleads_buyer_request_matches m
  join public.urbanleads_buyer_requests r on r.id = m.request_id
 where m.lead_id = l.id
   and l.source = 'UrbanLeads Buyer Request';

-- Retry matching for retained, explicitly consented buyer requests.
-- Only businesses that have enabled both public listings and buyer requests
-- are eligible. A request can be delivered to at most five unique businesses.
CREATE OR REPLACE FUNCTION public.match_pending_urbanleads_buyer_requests(p_batch_size integer DEFAULT 50)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
  v_request record;
  v_business record;
  v_terms text[];
  v_requirement_terms text[];
  v_min_category_hits integer;
  v_category_hits integer;
  v_requirement_hits integer;
  v_match_score integer;
  v_lead_id uuid;
  v_added integer;
  v_requests integer := 0;
  v_total_matches integer := 0;
BEGIN
  FOR v_request IN
    SELECT r.*
    FROM public.urbanleads_buyer_requests r
    WHERE r.consent_at IS NOT NULL
      AND r.consent_text IS NOT NULL
      AND r.matched_business_count < 5
    ORDER BY r.created_at
    FOR UPDATE SKIP LOCKED
    LIMIT greatest(1, least(coalesce(p_batch_size, 50), 200))
  LOOP
    v_requests := v_requests + 1;
    PERFORM pg_advisory_xact_lock(hashtextextended(v_request.id::text, 1));
    v_terms := public.urbanleads_buyer_request_terms(v_request.category, 2, 18);
    v_min_category_hits := CASE WHEN cardinality(v_terms) > 1 THEN 2 ELSE 1 END;
    v_requirement_terms := public.urbanleads_buyer_request_terms(
      v_request.requirement, 4, 40,
      ARRAY['need','want','looking','please','share','quotation','quote','price',
        'from','with','this','that','have','home','near','your','their',
        'for','and','the','our','some','any']
    );
    SELECT count(*) INTO v_added FROM public.urbanleads_buyer_request_matches m WHERE m.request_id = v_request.id;
    FOR v_business IN
      SELECT b.id, b.name, b.business_type, b.niche, b.description, b.location, b.services
      FROM public.businesses b
      WHERE b.public_listing_enabled = true AND b.buyer_requests_enabled = true
        AND nullif(trim(coalesce(b.location,'')),'') IS NOT NULL
        AND public.urbanleads_location_matches(v_request.customer_location, b.location)
        AND NOT EXISTS (SELECT 1 FROM public.urbanleads_buyer_request_matches m
          WHERE m.request_id = v_request.id AND m.business_id = b.id)
      ORDER BY b.created_at
    LOOP
      SELECT count(*) INTO v_category_hits FROM unnest(v_terms) AS t(term)
      WHERE t.term = ANY(public.urbanleads_buyer_request_terms(
        coalesce(v_business.business_type,'') || ' ' || coalesce(v_business.niche,'') || ' ' ||
        coalesce(v_business.description,'') || ' ' || array_to_string(coalesce(v_business.services,'{}'::text[]),' '), 2, 100));
      IF v_category_hits < v_min_category_hits THEN CONTINUE; END IF;
      SELECT count(*) INTO v_requirement_hits FROM unnest(v_requirement_terms) AS t(term)
      WHERE t.term = ANY(public.urbanleads_buyer_request_terms(
        coalesce(v_business.business_type,'') || ' ' || coalesce(v_business.niche,'') || ' ' ||
        coalesce(v_business.description,'') || ' ' || array_to_string(coalesce(v_business.services,'{}'::text[]),' '), 2, 100));
      v_match_score := least(100, 55 + least(v_category_hits,5) * 8 + least(v_requirement_hits,5) * 3);
      INSERT INTO public.leads(
        business_id,name,phone,email,message,source,status,score,intent_level,score_breakdown,
        score_reasons,score_disclaimer,qualification_status,qualification_notes,consent_at,
        consent_text,customer_location,intent_summary,preferred_contact_method
      ) VALUES (
        v_business.id,v_request.customer_name,v_request.phone,v_request.email,
        v_request.requirement ||
          CASE WHEN v_request.budget IS NOT NULL THEN E'\nBudget: ' || left(v_request.budget,120) ELSE '' END ||
          CASE WHEN v_request.timeline IS NOT NULL THEN E'\nTimeline: ' || left(v_request.timeline,120) ELSE '' END,
        'UrbanLeads Buyer Request','New',55,'Customer-submitted buying request',
        jsonb_build_object('buyer_request_match',v_match_score,'category_term_coverage',v_category_hits,
          'requirement_term_overlap',v_requirement_hits,'customer_submitted_requirement',true),
        jsonb_build_array('Customer submitted a requirement and explicitly consented to sharing'),
        'Customer-submitted request; matching score reflects relevance, not verified purchase probability.',
        'Unreviewed','Customer requested a response to this requirement.',
        v_request.consent_at,v_request.consent_text,v_request.customer_location,
        'Opt-in buyer request for ' || v_request.category || ' in ' || v_request.customer_location,
        v_request.preferred_contact_method
      ) RETURNING id INTO v_lead_id;
      INSERT INTO public.urbanleads_buyer_request_matches(request_id,business_id,lead_id,match_score)
      VALUES(v_request.id,v_business.id,v_lead_id,v_match_score);
      INSERT INTO public.leadpilot_followups(business_id,lead_id,lead_reference,due_at,note)
      VALUES(v_business.id,v_lead_id,v_lead_id::text,now()+interval '24 hours',
        'Review and respond to this customer-submitted buyer request.');
      v_added := v_added + 1;
      v_total_matches := v_total_matches + 1;
      EXIT WHEN v_added >= 5;
    END LOOP;
    UPDATE public.urbanleads_buyer_requests r
    SET matched_business_count = (SELECT count(*) FROM public.urbanleads_buyer_request_matches m WHERE m.request_id=r.id)
    WHERE r.id=v_request.id;
  END LOOP;
  RETURN jsonb_build_object('processed_requests',v_requests,'new_matches',v_total_matches);
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.match_pending_urbanleads_buyer_requests(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.match_pending_urbanleads_buyer_requests(integer) TO service_role;
SELECT cron.schedule('urbanleads-match-pending-buyer-requests','*/5 * * * *',
  $job$SELECT public.match_pending_urbanleads_buyer_requests(50);$job$);
