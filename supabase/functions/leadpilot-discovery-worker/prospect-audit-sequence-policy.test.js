import { validateProspectAuditSequence } from "./prospect-audit-sequence-policy.js";

const event = (patch = {}) => ({
  eventId: "evt-1", prospectId: "p-1", idempotencyKey: "p-1:1",
  sequence: 1, previousEventId: null, occurredAt: "2026-12-12T10:00:00.000Z", ...patch,
});

Deno.test("accepts a contiguous per-prospect event chain", () => {
  const result = validateProspectAuditSequence([
    event(),
    event({ eventId: "evt-2", idempotencyKey: "p-1:2", sequence: 2, previousEventId: "evt-1", occurredAt: "2026-12-12T10:01:00.000Z" }),
  ]);
  if (!result.valid || result.persistsEvents || result.durableIdempotency) throw new Error("Expected valid pure sequence check");
});

Deno.test("rejects duplicate event IDs and idempotency keys", () => {
  const result = validateProspectAuditSequence([event(), event()]);
  if (!result.reasons.includes("event_1_duplicate_event_id") || !result.reasons.includes("event_1_duplicate_idempotency_key")) {
    throw new Error("Replay must be detected");
  }
});

Deno.test("rejects gaps, broken previous-event links, and timestamp regressions", () => {
  const result = validateProspectAuditSequence([
    event(),
    event({ eventId: "evt-3", idempotencyKey: "p-1:3", sequence: 3, previousEventId: "wrong", occurredAt: "2026-12-12T09:00:00.000Z" }),
  ]);
  for (const reason of ["event_1_sequence_not_contiguous", "event_1_previous_event_link_mismatch", "event_1_timestamp_order_regression"]) {
    if (!result.reasons.includes(reason)) throw new Error("Expected " + reason);
  }
});

Deno.test("keeps sequence chains independent across prospects", () => {
  const result = validateProspectAuditSequence([
    event(),
    event({ eventId: "evt-other", prospectId: "p-2", idempotencyKey: "p-2:1" }),
  ]);
  if (!result.valid) throw new Error("Independent prospect streams should each start at sequence one");
});

Deno.test("rejects malformed initial sequence and missing idempotency key", () => {
  const result = validateProspectAuditSequence([event({ sequence: 2, idempotencyKey: "" })]);
  if (!result.reasons.includes("event_0_initial_sequence_must_be_one") || !result.reasons.includes("event_0_idempotency_key_missing")) {
    throw new Error("Malformed sequence envelope accepted");
  }
});
