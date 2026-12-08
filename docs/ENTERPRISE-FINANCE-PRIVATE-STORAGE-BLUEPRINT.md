# UrbanLeads Enterprise Finance — private document storage blueprint

Status: implementation contract only; no live bucket, table, policy, or upload endpoint is created by this document.

## Storage contract

- Bucket: `urbanleads-finance-private`, private only.
- Object key: `<business_uuid>/<document_uuid>/source.<pdf|csv|xlsx>`.
- Server verifies the authenticated user owns the business before accepting the upload; never trust a browser-supplied business ID or actor ID.
- File bytes are validated before storage and SHA-256 is calculated server-side. A client-provided hash is not proof of content.
- Keep original filename as metadata only; never use it as a path segment.
- Never issue public URLs. If a user must download a file, issue a short-lived signed URL only after a fresh tenant/role check, or stream it through an authenticated server endpoint.
- The application server must enforce upload limits, MIME allowlist, file signature checks, malware/content scanning where available, and quarantine-first processing.
- Do not log document contents, OCR text, access tokens, signed URLs, bank details, or full filenames.

## Proposed private database records

### `private.finance_documents`

- `id uuid primary key`
- `business_id uuid not null references public.businesses(id)`
- `uploaded_by uuid not null references auth.users(id)`
- `storage_bucket text not null check (storage_bucket = 'urbanleads-finance-private')`
- `storage_key text not null unique`
- `original_filename text not null`
- `mime_type text not null`
- `byte_size bigint not null check (byte_size > 0 and byte_size <= 15728640)`
- `sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$')`
- `status text not null check (status in ('quarantined','ready_for_review','attached_to_invoice','rejected','deleted'))`
- `created_at timestamptz not null default now()`, `updated_at timestamptz not null default now()`

### `private.finance_audit_events`

- `id uuid primary key`
- `business_id uuid not null references public.businesses(id)`
- `actor_user_id uuid not null references auth.users(id)`
- `event_type text not null`, `resource_type text not null`, `resource_id uuid not null`
- `from_status text`, `to_status text`, `reason_code text`
- `metadata jsonb not null default '{}'` with strict server-side allowlist
- `occurred_at timestamptz not null default now()`
- append-only: no client UPDATE/DELETE; writes through a server-side transaction after verifying business ownership and role

## Access-control requirements before production

1. Keep the `private` schema unexposed to the Supabase Data API.
2. Keep the bucket private; Storage policies must join object key's first path segment to the owning business and require a verified owner/authorized enterprise role.
3. Use `auth.uid()` plus the existing business ownership relationship; never authorize from user-editable `user_metadata`.
4. Deny anonymous access, public listing, and cross-tenant object reads.
5. Service role credentials stay server-side only.
6. Persist document state changes and audit events atomically. Audit history is append-only.
7. Before applying a migration: generate it with the Supabase CLI, inspect exact existing business key/role schema, run SQL tests and Supabase advisors, then request explicit approval for live schema/storage changes.

## Current code boundary

`finance-document-manifest.js` validates metadata and models quarantine/review transitions. It does not upload, create a bucket, enforce RLS, calculate the file hash, or persist an audit record. Those require server integration and database/storage policy deployment.
