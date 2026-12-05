-- Reject malformed deduplication and contact hashes at the database boundary.
-- The Edge Function generates SHA-256 hex digests; this prevents empty or arbitrary
-- values from bypassing the per-contact rate limit if another service calls the RPC.

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'urbanleads_buyer_requests_contact_hash_sha256_check'
      and conrelid = 'public.urbanleads_buyer_requests'::regclass
  ) then
    alter table public.urbanleads_buyer_requests
      add constraint urbanleads_buyer_requests_contact_hash_sha256_check
      check (contact_hash ~ '^[0-9a-f]{64}$');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'urbanleads_buyer_requests_dedupe_key_sha256_check'
      and conrelid = 'public.urbanleads_buyer_requests'::regclass
  ) then
    alter table public.urbanleads_buyer_requests
      add constraint urbanleads_buyer_requests_dedupe_key_sha256_check
      check (dedupe_key ~ '^[0-9a-f]{64}$');
  end if;
end
$$;

comment on constraint urbanleads_buyer_requests_contact_hash_sha256_check
  on public.urbanleads_buyer_requests is
  'Only lowercase 64-character SHA-256 hex digests are accepted for contact-based rate limiting.';

comment on constraint urbanleads_buyer_requests_dedupe_key_sha256_check
  on public.urbanleads_buyer_requests is
  'Only lowercase 64-character SHA-256 hex digests are accepted as buyer-request idempotency keys.';
