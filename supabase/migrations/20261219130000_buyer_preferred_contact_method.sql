-- Store the buyer's explicit preferred response channel.
-- Existing requests receive a neutral default; no channel is inferred from contact data.
alter table public.urbanleads_buyer_requests
  add column if not exists preferred_contact_method text not null default 'no_preference';

alter table public.urbanleads_buyer_requests
  alter column preferred_contact_method set default 'no_preference';

update public.urbanleads_buyer_requests
set preferred_contact_method = 'no_preference'
where preferred_contact_method is null;

alter table public.urbanleads_buyer_requests
  alter column preferred_contact_method set not null;

do $constraint$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'urbanleads_buyer_requests_preferred_contact_method_check'
      and conrelid = 'public.urbanleads_buyer_requests'::regclass
  ) then
    alter table public.urbanleads_buyer_requests
      add constraint urbanleads_buyer_requests_preferred_contact_method_check
      check (preferred_contact_method in ('phone_call', 'whatsapp', 'email', 'no_preference'));
  end if;
end
$constraint$;

comment on column public.urbanleads_buyer_requests.preferred_contact_method is
'Buyer-selected response channel: phone_call, whatsapp, email, or no_preference. Legacy requests default to no_preference; never infer from stored contact details.';
