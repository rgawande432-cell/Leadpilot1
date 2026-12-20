-- Owner-attested verification for customer-submitted buyer-request CRM leads.
-- This is not OTP verification and does not imply the buyer reconfirmed the purchase.
alter table public.leads
  add column if not exists contact_verified_at timestamptz,
  add column if not exists contact_verification_method text,
  add column if not exists contact_verification_note text,
  add column if not exists contact_verified_by uuid references auth.users(id);

-- Protect the audit columns even though authenticated owners have table-level
-- UPDATE permission for other CRM fields. Only the private, owner-checked RPC
-- (owned by postgres) can write these four columns.
create or replace function public.guard_buyer_request_contact_verification_fields()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog
as $guard$
begin
  if current_user <> 'postgres' then
    if new.contact_verified_at is distinct from old.contact_verified_at
       or new.contact_verification_method is distinct from old.contact_verification_method
       or new.contact_verification_note is distinct from old.contact_verification_note
       or new.contact_verified_by is distinct from old.contact_verified_by then
      raise exception 'Contact verification fields can only be changed through the owner verification workflow';
    end if;
  end if;
  return new;
end
$guard$;

drop trigger if exists guard_buyer_request_contact_verification_fields on public.leads;
create trigger guard_buyer_request_contact_verification_fields
before update of contact_verified_at, contact_verification_method, contact_verification_note, contact_verified_by
on public.leads
for each row execute function public.guard_buyer_request_contact_verification_fields();

-- Keep the SECURITY DEFINER implementation in a non-exposed schema. The
-- public RPC below is SECURITY INVOKER and delegates to this fully checked
-- function. Do not expose the private schema through the Supabase API.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.mark_buyer_request_lead_contact_verified(
  p_lead_id uuid,
  p_method text,
  p_note text
) returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth, pg_temp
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
alter function private.mark_buyer_request_lead_contact_verified(uuid,text,text) owner to postgres;
revoke all on function private.mark_buyer_request_lead_contact_verified(uuid,text,text) from public, anon;
grant execute on function private.mark_buyer_request_lead_contact_verified(uuid,text,text) to authenticated;

create or replace function public.mark_buyer_request_lead_contact_verified(
  p_lead_id uuid,
  p_method text,
  p_note text
) returns uuid
language sql
security invoker
set search_path = pg_catalog, public, private, pg_temp
as $wrapper$
  select private.mark_buyer_request_lead_contact_verified(p_lead_id, p_method, p_note);
$wrapper$;
revoke all on function public.mark_buyer_request_lead_contact_verified(uuid,text,text) from public, anon;
grant execute on function public.mark_buyer_request_lead_contact_verified(uuid,text,text) to authenticated;

comment on function public.mark_buyer_request_lead_contact_verified(uuid,text,text) is
'Owner-attested contact verification for consented UrbanLeads Buyer Request leads. Not OTP verification; requires actual buyer contact and a human evidence note. Direct writes to verification audit fields are blocked by a trigger.';
