import { validateProspectAuditWrite } from "./prospect-audit-write-policy.js";

const valid = () => ({
  event: {
    businessId: "biz-1", prospectId: "prospect-1", actorType: "business_owner",
    actorId: "user-1", idempotencyKey: "prospect-1:2", sequence: 2, previousEventId: "evt-1",
  },
  context: {
    prospectBusinessId: "biz-1", authorizedActorIds: ["user-1"],
    actorRole: "owner", currentSequence: 1, currentEventId: "evt-1",
  },
});

Deno.test("accepts an authorized business-scoped next event as preflight only", () => {
  const { event, context } = valid();
  const result = validateProspectAuditWrite(event, context);
  if (!result.valid || !result.requiresTransactionalRecheck || result.persistsEvent || result.authorizesCrmPromotion) {
    throw new Error("Expected valid preflight without side effects");
  }
});

Deno.test("rejects cross-business prospect scope and unauthorized actors", () => {
  const first = valid(); first.context.prospectBusinessId = "biz-other";
  if (!validateProspectAuditWrite(first.event, first.context).reasons.includes("business_scope_mismatch")) throw new Error("Cross-business scope accepted");
  const second = valid(); second.context.authorizedActorIds = [];
  if (!validateProspectAuditWrite(second.event, second.context).reasons.includes("actor_not_authorized_for_business")) throw new Error("Unauthorized actor accepted");
});

Deno.test("rejects disallowed roles and unauthorized system workers", () => {
  const role = valid(); role.context.actorRole = "viewer";
  if (!validateProspectAuditWrite(role.event, role.context).reasons.includes("actor_role_not_permitted")) throw new Error("Viewer role accepted");
  const system = valid(); system.event.actorType = "system"; system.event.actorId = ""; system.context.systemWorkerAuthorized = false;
  if (!validateProspectAuditWrite(system.event, system.context).reasons.includes("system_worker_not_authorized")) throw new Error("Untrusted system worker accepted");
});

Deno.test("detects stale sequence and previous-event concurrency conflicts", () => {
  const stale = valid(); stale.event.sequence = 3;
  if (!validateProspectAuditWrite(stale.event, stale.context).reasons.includes("concurrent_sequence_conflict")) throw new Error("Stale sequence accepted");
  const fork = valid(); fork.event.previousEventId = "other-event";
  if (!validateProspectAuditWrite(fork.event, fork.context).reasons.includes("concurrent_previous_event_conflict")) throw new Error("Forked chain accepted");
});

Deno.test("requires an idempotency key and a permitted role", () => {
  const input = valid(); input.event.idempotencyKey = ""; input.context.actorRole = "staff";
  const reasons = validateProspectAuditWrite(input.event, input.context).reasons;
  if (!reasons.includes("idempotency_key_missing") || !reasons.includes("actor_role_not_permitted")) throw new Error("Missing write guards");
});
