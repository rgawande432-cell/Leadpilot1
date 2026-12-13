const ALLOWED_EVENTS = new Set([
  "candidate_discovered", "contact_verification_recorded", "buyer_intent_confirmed",
  "consent_granted", "consent_revoked", "contact_suppressed", "owner_review_approved",
  "owner_review_rejected", "candidate_dismissed",
]);
const ALLOWED_ACTORS = new Set(["business_owner", "authorized_staff", "system"]);

function validHttpsEvidence(value) {
  try {
    const url = new URL(String(value ?? "").trim());
    return url.protocol === "https:" && url.hostname.includes(".") && !url.username && !url.password &&
      !["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  } catch { return false; }
}

/**
 * Validates one append-only audit event envelope. This is a pure policy helper:
 * it does not persist events, mutate prospects, or authorize CRM promotion.
 */
export function validateProspectAuditEvent(event = {}, options = {}) {
  const reasons = [];
  const now = Number.isFinite(options.now) ? options.now :
    (Number.isFinite(Date.parse(String(options.now ?? ""))) ? Date.parse(String(options.now)) : Date.now());
  const occurredAt = Date.parse(String(event.occurredAt ?? ""));
  if (typeof event.eventId !== "string" || !event.eventId.trim()) reasons.push("event_id_missing");
  if (typeof event.prospectId !== "string" || !event.prospectId.trim()) reasons.push("prospect_id_missing");
  if (!ALLOWED_EVENTS.has(String(event.eventType ?? ""))) reasons.push("event_type_invalid");
  const actorType = String(event.actorType ?? "");
  if (!ALLOWED_ACTORS.has(actorType)) reasons.push("actor_type_invalid");
  if (actorType !== "system" && (typeof event.actorId !== "string" || !event.actorId.trim())) reasons.push("human_actor_id_missing");
  if (!Number.isFinite(occurredAt) || occurredAt > now) reasons.push("event_timestamp_invalid");
  if (event.eventType !== "candidate_discovered" && !validHttpsEvidence(event.evidenceUrl)) reasons.push("evidence_url_missing_or_invalid");
  if (event.containsRawContactData === true) reasons.push("raw_contact_data_forbidden");
  if (event.mutable === true || event.operation === "update" || event.operation === "delete") reasons.push("audit_event_must_be_append_only");
  return { valid: reasons.length === 0, reasons, appendOnly: true, persistsEvent: false, createsCrmLead: false };
}
