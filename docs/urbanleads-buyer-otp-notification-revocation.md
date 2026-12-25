# Buyer OTP persistence and delivery safety

The feature branch contains an isolated OTP helper and a draft database migration/RPC design. Nothing here is enabled in the live buyer-request endpoint.

## Persistence and atomic verification

`urbanleads_buyer_otp_challenges` stores a UUID, channel kind, keyed channel hash, keyed code hash, ten-minute expiry, attempt count, and consumed/verified timestamps. Plaintext OTP codes and destinations are not stored. Public/anon/authenticated table access is revoked; only the service role is granted access where that role exists.

The create RPC stores a challenge hash and fixed expiry. The verify RPC uses one conditional UPDATE to increment the attempt counter and consume a successful challenge in the same transaction. PostgreSQL row locking serializes concurrent attempts: only one request can transition a challenge to verified. Five wrong attempts lock the challenge. Expired and already-consumed challenges cannot be reused.

The HMAC signing key must be generated and held only by a trusted Edge Function secret manager. It is deliberately not configured in this repository or production. The endpoint must reject all OTP operations while this key and a delivery adapter are absent. Before production use, add per-contact/IP issuance throttles, resend cooldown, retention cleanup, destination verification and concurrency tests against the deployed Postgres version.

## Provider-neutral delivery adapter

The interface requires a provider message/receipt ID before reporting acceptance. With no configured adapter it returns `provider_not_configured`; this does not send or claim delivery. Provider errors must be retried by a future outbox worker and never logged with OTP or destination.

## Revocation and notification delivery

Existing in-app notification and CRM rows are historical records. Supplier opt-out blocks future matching. Preserve historical matches and CRM records; do not delete them. An external delivery system does not currently exist, so no outbox or dead-letter table is added. If one is introduced later, it must cancel queued unsent deliveries on opt-out, re-check opt-in immediately before send, record provider receipt IDs, retry bounded transient failures with exponential backoff, and move terminal failures to a dead-letter state.

## Public self-service

The public buyer form is `https://urbanbuying.com/buyer-request.html`; the business-owner route is `https://urbanbuying.com/`. Buyer requests still require explicit consent. Supplier matching requires the owner to select materials/service areas and opt into both public listing and buyer requests. No OTP is claimed as active and no supplier is activated automatically.


## Supplier opt-out revocation contract (tested, not yet wired to a queue)

The current schema has no external notification outbox or provider delivery state, so there is no real queued delivery to cancel and no dead-letter queue to operate. A provider-neutral policy test now defines the safe future transition: queued/pending/retry-wait records with no provider receipt become cancelled; a send already in progress is marked for reconciliation and must not be falsely reported as cancelled; provider-accepted, sent, delivered, terminal-failure and historical CRM/match records remain unchanged. A real worker must re-check current supplier opt-in immediately before each provider call and must never retry a revoked supplier. The policy module is a tested contract only; it does not mutate database rows or claim external delivery.
