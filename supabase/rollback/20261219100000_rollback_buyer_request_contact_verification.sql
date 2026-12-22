-- Test/operations rollback for PR #207. Run after the #225 rollback.
begin;
drop function if exists public.mark_buyer_request_lead_contact_verified(uuid,text,text);
drop function if exists private.mark_buyer_request_lead_contact_verified(uuid,text,text);
drop trigger if exists guard_buyer_request_contact_verification_fields on public.leads;
drop function if exists public.guard_buyer_request_contact_verification_fields();
alter table public.leads
  drop column if exists contact_verified_at,
  drop column if exists contact_verification_method,
  drop column if exists contact_verification_note,
  drop column if exists contact_verified_by;
alter table public.urbanleads_buyer_requests drop column if exists preferred_contact_method;
commit;
