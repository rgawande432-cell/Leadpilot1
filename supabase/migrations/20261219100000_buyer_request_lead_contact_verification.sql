-- Owner-attested verification for customer-submitted buyer-request CRM leads.
-- This is not OTP verification and does not imply the buyer reconfirmed the purchase.
alter table public.leads
  add column if not exists contact_verified_at timestamptz,
  add column if not exists contact_verification_method text,
  add column if not exists contact_verification_note text,
  add column if not exists contact_verified_by uuid references auth.users(id);

create or replace function public.mark_buyer_request_lead_contact_verified(
  p_lead_id uuid,
  p_method text,
  p_note text
) returns uuid
language plpgsql
security invoker
set search_path = public, pg_temp
as $function$
declare
  v_lead public.leads%rowtype;
  v_owner_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if p_method is null or p_method not in ('phone_call','email_reply','customer_form','other') then
    raise exception 'Unsupported verification method';
  end if;
  if p_note is null or length(btrim(p_note)) < 10 or length(p_note) > 500 then
    raise exception 'Add a verification note (10 to 500 characters)';
  end if;

  select * into v_lead
  from public.leads
  where id = p_lead_id
    and source = 'UrbanLeads Buyer Request'
  for update;

  if not found then
    raise exception 'Buyer-request lead not found';
  end if;

  select owner_user_id into v_owner_id
  from public.businesses
  where id = v_lead.business_id;

  if v_owner_id is distinct from auth.uid() then
    raise exception 'Business owner access denied';
  end if;

  if v_lead.consent_at is null or nullif(btrim(v_lead.consent_text), '') is null then
    raise exception 'Explicit buyer consent is required';
  end if;

  if coalesce(v_lead.qualification_status, '') in ('Rejected','Invalid','Spam') then
    raise exception 'Rejected lead cannot be verified';
  end if;

  update public.leads
  set contact_verified_at = now(),
      contact_verification_method = p_method,
      contact_verification_note = btrim(p_note),
      contact_verified_by = auth.uid()
  where id = p_lead_id;

  return p_lead_id;
end
$function$;

revoke all on function public.mark_buyer_request_lead_contact_verified(uuid,text,text) from public;
revoke all on function public.mark_buyer_request_lead_contact_verified(uuid,text,text) from anon;
grant execute on function public.mark_buyer_request_lead_contact_verified(uuid,text,text) to authenticated;

comment on function public.mark_buyer_request_lead_contact_verified(uuid,text,text) is
'Owner-attested contact verification for consented UrbanLeads Buyer Request leads. Not OTP verification; requires actual buyer contact and a human evidence note.';
