/**
 * UrbanLeads Finance — tenant-scoped human review workflow primitives.
 * Pure functions only: callers must persist atomically in a server-side,
 * RLS-protected database transaction. This module never authorizes payment.
 */
const STATES = new Set(["imported", "under_review", "needs_information", "approved", "rejected"]);
const TRANSITIONS = {
  imported: new Set(["under_review", "rejected"]),
  under_review: new Set(["needs_information", "approved", "rejected"]),
  needs_information: new Set(["under_review", "rejected"]),
  approved: new Set(),
  rejected: new Set()
};
const REVIEW_ROLES = new Set(["owner", "admin", "finance_manager", "finance_reviewer"]);
const APPROVAL_ROLES = new Set(["owner", "admin", "finance_manager"]);
const clean = (v, max = 160) => String(v ?? "").trim().slice(0, max);
const fail = code => ({ ok: false, error: code });

export function transitionInvoiceReview(current, command) {
  if (!current || !command || typeof current !== "object" || typeof command !== "object") return fail("invalid_input");
  const businessId = clean(command.businessId, 128);
  const actorId = clean(command.actorId, 128);
  const role = clean(command.role, 40);
  const invoiceId = clean(current.invoiceId, 128);
  if (!businessId || !actorId || !invoiceId) return fail("tenant_actor_invoice_required");
  if (clean(current.businessId, 128) !== businessId) return fail("tenant_scope_mismatch");
  if (!REVIEW_ROLES.has(role)) return fail("role_not_authorized");
  const from = clean(current.reviewStatus, 40);
  const to = clean(command.toStatus, 40);
  if (!STATES.has(from) || !STATES.has(to)) return fail("unknown_review_status");
  if (!TRANSITIONS[from]?.has(to)) return fail("transition_not_allowed");
  if (to === "approved" && !APPROVAL_ROLES.has(role)) return fail("approval_role_required");
  const reason = clean(command.reason, 1000);
  if ((to === "rejected" || to === "needs_information") && reason.length < 3) return fail("decision_reason_required");
  const now = command.at instanceof Date ? command.at.toISOString() : clean(command.at, 40);
  if (!now || !Number.isFinite(Date.parse(now))) return fail("valid_timestamp_required");
  return {
    ok: true,
    invoice: {
      ...current,
      reviewStatus: to,
      reviewVersion: Math.max(0, Number(current.reviewVersion) || 0) + 1,
      updatedAt: now,
      lastReviewedBy: actorId,
      lastDecisionReason: reason || null,
      paymentAction: "none"
    },
    auditEvent: {
      eventType: "invoice_review_transition",
      businessId,
      invoiceId,
      actorId,
      actorRole: role,
      fromStatus: from,
      toStatus: to,
      reason: reason || null,
      occurredAt: now
    },
    paymentAction: "none"
  };
}

export function createFinanceAuditEvent(input) {
  if (!input || typeof input !== "object") return fail("invalid_input");
  const businessId = clean(input.businessId, 128);
  const actorId = clean(input.actorId, 128);
  const eventType = clean(input.eventType, 80);
  const resourceId = clean(input.resourceId, 128);
  const occurredAt = input.occurredAt instanceof Date ? input.occurredAt.toISOString() : clean(input.occurredAt, 40);
  if (!businessId || !actorId || !eventType || !resourceId) return fail("audit_identity_fields_required");
  if (!Number.isFinite(Date.parse(occurredAt))) return fail("valid_timestamp_required");
  const allowedMetadata = {};
  const metadata = input.metadata && typeof input.metadata === "object" ? input.metadata : {};
  for (const key of ["fromStatus", "toStatus", "source", "reasonCode", "documentType", "reviewVersion"]) {
    if (metadata[key] !== undefined) allowedMetadata[key] = typeof metadata[key] === "number" ? metadata[key] : clean(metadata[key], 300);
  }
  return {
    ok: true,
    event: {
      businessId,
      actorId,
      eventType,
      resourceType: clean(input.resourceType || "invoice", 40),
      resourceId,
      occurredAt,
      metadata: allowedMetadata
    }
  };
}
