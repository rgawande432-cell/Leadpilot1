-- Remove non-RLS table privileges from public API roles.
-- RLS remains the row-level authorization boundary for authenticated owners.
revoke all privileges on table public.leads from anon;
revoke references, trigger, truncate on table public.leads from authenticated;

revoke all privileges on table public.leadpilot_notifications from anon;
revoke references, trigger, truncate on table public.leadpilot_notifications from authenticated;

revoke all privileges on table public.leadpilot_followups from anon;
revoke references, trigger, truncate on table public.leadpilot_followups from authenticated;

-- Buyer request records and their hash-only attempt ledger stay service-role only.
revoke all privileges on table public.urbanleads_buyer_requests from public, anon, authenticated;
revoke all privileges on table public.urbanleads_buyer_request_matches from public, anon, authenticated;
revoke all privileges on table public.urbanleads_buyer_request_attempts from public, anon, authenticated;
grant all privileges on table public.urbanleads_buyer_requests to service_role;
grant all privileges on table public.urbanleads_buyer_request_matches to service_role;
grant all privileges on table public.urbanleads_buyer_request_attempts to service_role;
