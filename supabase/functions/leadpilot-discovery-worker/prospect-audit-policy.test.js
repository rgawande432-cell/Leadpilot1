import { validateProspectAuditEvent } from "./prospect-audit-policy.js";

const validEvent = () => ({
  eventId: "evt-001", prospectId: "prospect-001", eventType: "consent_granted",
  actorType: "business_owner", actorId: "owner-001", occurredAt: "2026-12-12T10:00:00.000Z",
  evidenceUrl: "https://example.com/consent-proof", containsRawContactData: false,
});

Deno.test("accepts a well-formed append-only audit event envelope", () => {
  const result = validateProspectAuditEvent(validEvent(), { now: "2026-12-13T00:00:00.000Z" });
  if (!result.valid || !result.appendOnly || result.persistsEvent || result.createsCrmLead) throw new Error("Expected validation only, without side effects");
});

Deno.test("requires event, prospect, actor, timestamp, and allowlisted event type", () => {
  const event = validEvent();
  event.eventId = ""; event.prospectId = ""; event.actorId = ""; event.eventType = "arbitrary";
  event.occurredAt = "not-a-date";
  const reasons = validateProspectAuditEvent(event, { now: "2026-12-13T00:00:00.000Z" }).reasons;
  for (const reason of ["event_id_missing", "prospect_id_missing", "human_actor_id_missing", "event_type_invalid", "event_timestamp_invalid"]) {
    if (!reasons.includes(reason)) throw new Error("Expected reason: " + reason);
  }
});

Deno.test("requires evidence for sensitive events and rejects unsafe evidence URLs", () => {
  for (const url of ["", "http://example.com/proof", "https://localhost/proof", "https://u:p@example.com/proof"]) {
    const event = validEvent(); event.evidenceUrl = url;
    if (!validateProspectAuditEvent(event, { now: "2026-12-13T00:00:00.000Z" }).reasons.includes("evidence_url_missing_or_invalid")) {
      throw new Error("Invalid evidence URL accepted: " + url);
    }
  }
});

Deno.test("rejects raw contact data and mutable or deleted audit events", () => {
  for (const patch of [{ containsRawContactData: true }, { mutable: true }, { operation: "delete" }, { operation: "update" }]) {
    const event = { ...validEvent(), ...patch };
    const result = validateProspectAuditEvent(event, { now: "2026-12-13T00:00:00.000Z" });
    if (result.valid) throw new Error("Unsafe audit event accepted");
  }
});

Deno.test("allows system actor without a human actor identifier", () => {
  const event = { ...validEvent(), actorType: "system", actorId: "" };
  if (!validateProspectAuditEvent(event, { now: "2026-12-13T00:00:00.000Z" }).valid) throw new Error("System actor should not require actorId");
});
