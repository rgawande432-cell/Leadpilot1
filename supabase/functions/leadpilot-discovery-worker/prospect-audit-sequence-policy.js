/**
 * Pure validation for an ordered batch of prospect audit events.
 * This detects duplicate/replayed envelopes and broken per-prospect chains;
 * it does not provide durable idempotency without a transactional database constraint.
 */
export function validateProspectAuditSequence(events = []) {
  const reasons = [];
  if (!Array.isArray(events)) return { valid: false, reasons: ["events_not_an_array"], persistsEvents: false };
  const seenIds = new Set();
  const seenKeys = new Set();
  const lastByProspect = new Map();

  for (let index = 0; index < events.length; index += 1) {
    const event = events[index] ?? {};
    const eventId = String(event.eventId ?? "").trim();
    const prospectId = String(event.prospectId ?? "").trim();
    const idempotencyKey = String(event.idempotencyKey ?? "").trim();
    const sequence = event.sequence;
    const occurredAt = Date.parse(String(event.occurredAt ?? ""));
    const prefix = `event_${index}_`;

    if (!eventId) reasons.push(prefix + "event_id_missing");
    else if (seenIds.has(eventId)) reasons.push(prefix + "duplicate_event_id");
    else seenIds.add(eventId);
    if (!prospectId) reasons.push(prefix + "prospect_id_missing");
    if (!idempotencyKey) reasons.push(prefix + "idempotency_key_missing");
    else if (seenKeys.has(idempotencyKey)) reasons.push(prefix + "duplicate_idempotency_key");
    else seenKeys.add(idempotencyKey);
    if (!Number.isInteger(sequence) || sequence < 1) reasons.push(prefix + "sequence_invalid");
    if (!Number.isFinite(occurredAt)) reasons.push(prefix + "timestamp_invalid");

    if (prospectId && Number.isInteger(sequence) && sequence > 0) {
      const previous = lastByProspect.get(prospectId);
      if (!previous && sequence !== 1) reasons.push(prefix + "initial_sequence_must_be_one");
      if (previous) {
        if (sequence !== previous.sequence + 1) reasons.push(prefix + "sequence_not_contiguous");
        if (event.previousEventId !== previous.eventId) reasons.push(prefix + "previous_event_link_mismatch");
        if (Number.isFinite(occurredAt) && occurredAt < previous.occurredAt) reasons.push(prefix + "timestamp_order_regression");
      } else if (event.previousEventId != null && event.previousEventId !== "") {
        reasons.push(prefix + "unexpected_previous_event_id");
      }
      lastByProspect.set(prospectId, { eventId, sequence, occurredAt });
    }
  }

  return { valid: reasons.length === 0, reasons, persistsEvents: false, durableIdempotency: false };
}
