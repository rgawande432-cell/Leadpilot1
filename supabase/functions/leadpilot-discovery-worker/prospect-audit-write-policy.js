const HUMAN_ACTORS = new Set(["business_owner", "authorized_staff"]);
const ALLOWED_ROLES = new Set(["owner", "admin", "lead_manager"]);

/**
 * Preflight checks for a future transactional audit-event write.
 * Authorization facts must come from trusted server-side lookups, never client claims.
 * This helper performs no database reads/writes and cannot prevent races by itself.
 */
export function validateProspectAuditWrite(event = {}, context = {}) {
  const reasons = [];
  const actorType = String(event.actorType ?? "");
  const actorId = String(event.actorId ?? "");
  const businessId = String(event.businessId ?? "");
  const prospectBusinessId = String(context.prospectBusinessId ?? "");
  const authorizedActorIds = Array.isArray(context.authorizedActorIds) ? context.authorizedActorIds : [];
  const role = String(context.actorRole ?? "");
  const expectedSequence = Number.isInteger(context.currentSequence) ? context.currentSequence + 1 : NaN;
  const currentEventId = context.currentEventId == null ? null : String(context.currentEventId);

  if (!businessId || !prospectBusinessId || businessId !== prospectBusinessId) reasons.push("business_scope_mismatch");
  if (!String(event.prospectId ?? "").trim()) reasons.push("prospect_id_missing");
  if (!HUMAN_ACTORS.has(actorType) && actorType !== "system") reasons.push("actor_type_invalid");
  if (HUMAN_ACTORS.has(actorType)) {
    if (!actorId || !authorizedActorIds.includes(actorId)) reasons.push("actor_not_authorized_for_business");
    if (!ALLOWED_ROLES.has(role)) reasons.push("actor_role_not_permitted");
  }
  if (actorType === "system" && context.systemWorkerAuthorized !== true) reasons.push("system_worker_not_authorized");
  if (!String(event.idempotencyKey ?? "").trim()) reasons.push("idempotency_key_missing");
  if (!Number.isInteger(event.sequence) || !Number.isInteger(expectedSequence) || event.sequence !== expectedSequence) {
    reasons.push("concurrent_sequence_conflict");
  }
  if ((event.previousEventId ?? null) !== currentEventId) reasons.push("concurrent_previous_event_conflict");

  return {
    valid: reasons.length === 0,
    reasons,
    requiresTransactionalRecheck: true,
    persistsEvent: false,
    authorizesCrmPromotion: false,
  };
}
