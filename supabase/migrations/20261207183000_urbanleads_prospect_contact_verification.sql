-- Record owner-attested contact verification for public prospects.
-- This does NOT create a CRM lead or imply buyer consent to be contacted.
alter table public.leadpilot_public_prospects
  add column if not exists contact_verified_at timestamptz,
  add column if not exists contact_verification_method text,
  add column if not exists contact_verification_note text;

create or replace function public.mark_public_prospect_contact_verified(
  p_prospect_id uuid,
  p_method text,
  p_note text
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  p public.leadpilot_public_prospects%rowtype;
  owner_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_method is null or p_method not in ('phone_call','email_reply','customer_form','other') then
    raise exception 'Unsupported verification method';
  end if;
  if p_note is null or length(btrim(p_note)) < 10 or length(p_note) > 500 then
    raise exception 'Add a short verification note (10 to 500 characters)';
  end if;

  select * into p
  from public.leadpilot_public_prospects
  where id = p_prospect_id
  for update;
  if not found then raise exception 'Prospect not found'; end if;

  select owner_user_id into owner_id
  from public.businesses where id = p.business_id;
  if owner_id is distinct from auth.uid() then
    raise exception 'Business access denied';
  end if;
  if p.status = 'dismissed' then
    raise exception 'Dismissed prospect cannot be verified';
  end if;

  update public.leadpilot_public_prospects
  set status = 'contact_verified',
      contact_verified_at = now(),
      contact_verification_method = p_method,
      contact_verification_note = btrim(p_note),
      updated_at = now()
  where id = p.id;

  return p.id;
end
$function$;

revoke all on function public.mark_public_prospect_contact_verified(uuid,text,text) from public;
revoke all on function public.mark_public_prospect_contact_verified(uuid,text,text) from anon;
grant execute on function public.mark_public_prospect_contact_verified(uuid,text,text) to authenticated;

comment on function public.mark_public_prospect_contact_verified(uuid,text,text) is
'Owner-attested contact verification only. Does not create a CRM lead or establish buyer consent.';
