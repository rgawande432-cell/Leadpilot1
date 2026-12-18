-- Human Intelligence review ledger: owner-attested decisions, never CRM creation or outreach.
create table if not exists public.leadpilot_prospect_review_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete restrict,
  prospect_id uuid not null references public.leadpilot_public_prospects(id) on delete restrict,
  reviewer_user_id uuid not null references auth.users(id) on delete restrict,
  decision text not null check (decision in ('approved_for_manual_crm_review','rejected')),
  buyer_intent_confirmed boolean not null default false,
  source_evidence_reviewed boolean not null default false,
  consent_granted boolean not null default false,
  consent_purpose text,
  consent_channel text,
  contact_evidence_url text,
  consent_evidence_url text,
  reason_code text not null,
  policy_version text not null default 'urbanleads-human-intelligence-v1',
  idempotency_key uuid not null,
  created_at timestamptz not null default now(),
  constraint leadpilot_review_channel_check check (consent_channel is null or consent_channel in ('phone','email','whatsapp')),
  constraint leadpilot_review_purpose_check check (consent_purpose is null or consent_purpose = 'buyer_enquiry_follow_up'),
  constraint leadpilot_review_https_contact_check check (contact_evidence_url is null or (contact_evidence_url ~* '^https://[^/@[:space:]]+([/?#].*)?$')),
  constraint leadpilot_review_https_consent_check check (consent_evidence_url is null or (consent_evidence_url ~* '^https://[^/@[:space:]]+([/?#].*)?$')),
  constraint leadpilot_review_approval_gates check (
    decision <> 'approved_for_manual_crm_review'
    or (buyer_intent_confirmed and source_evidence_reviewed and consent_granted
        and consent_purpose = 'buyer_enquiry_follow_up'
        and consent_channel is not null
        and contact_evidence_url is not null
        and consent_evidence_url is not null)
  ),
  constraint leadpilot_review_idempotency_unique unique (business_id,idempotency_key)
);
create index if not exists leadpilot_review_events_prospect_created_idx
  on public.leadpilot_prospect_review_events(business_id,prospect_id,created_at desc);
alter table public.leadpilot_prospect_review_events enable row level security;
revoke all on public.leadpilot_prospect_review_events from anon, authenticated;
grant select on public.leadpilot_prospect_review_events to authenticated;
grant all on public.leadpilot_prospect_review_events to service_role;
drop policy if exists leadpilot_review_events_owner_read on public.leadpilot_prospect_review_events;
create policy leadpilot_review_events_owner_read
  on public.leadpilot_prospect_review_events for select to authenticated
  using (exists (
    select 1 from public.businesses b
    where b.id = leadpilot_prospect_review_events.business_id and b.owner_user_id = auth.uid()
  ));
create or replace function public.reject_leadpilot_review_event_mutation()
returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
  raise exception 'Prospect review events are append-only';
end $$;
drop trigger if exists leadpilot_review_events_append_only on public.leadpilot_prospect_review_events;
create trigger leadpilot_review_events_append_only
  before update or delete on public.leadpilot_prospect_review_events
  for each row execute function public.reject_leadpilot_review_event_mutation();
comment on table public.leadpilot_prospect_review_events is
'Append-only owner review ledger. Approval means manual CRM review only; it never creates a lead or authorizes outreach.';
