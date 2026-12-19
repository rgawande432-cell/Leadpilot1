import test from "node:test";
import assert from "node:assert/strict";
import { transitionInvoiceReview, createFinanceAuditEvent } from "../../leadpilot/enterprise/finance-review-workflow.js";

const base = { invoiceId: "inv-1", businessId: "biz-1", reviewStatus: "imported", reviewVersion: 0 };
const command = overrides => ({ businessId: "biz-1", actorId: "user-1", role: "finance_reviewer", toStatus: "under_review", at: "2026-12-08T10:00:00.000Z", ...overrides });

test("moves imported invoice into review and emits tenant-scoped audit event", () => {
  const result = transitionInvoiceReview(base, command());
  assert.equal(result.ok, true);
  assert.equal(result.invoice.reviewStatus, "under_review");
  assert.equal(result.invoice.reviewVersion, 1);
  assert.equal(result.auditEvent.businessId, "biz-1");
  assert.equal(result.paymentAction, "none");
});
test("prevents cross-tenant invoice access", () => {
  assert.equal(transitionInvoiceReview(base, command({ businessId: "biz-other" })).error, "tenant_scope_mismatch");
});
test("restricts approval to owner, admin or finance manager", () => {
  assert.equal(transitionInvoiceReview({ ...base, reviewStatus: "under_review" }, command({ toStatus: "approved" })).error, "approval_role_required");
  const result = transitionInvoiceReview({ ...base, reviewStatus: "under_review" }, command({ role: "finance_manager", toStatus: "approved" }));
  assert.equal(result.ok, true);
  assert.equal(result.invoice.paymentAction, "none");
});
test("requires reason for rejection and missing information", () => {
  assert.equal(transitionInvoiceReview(base, command({ toStatus: "rejected" })).error, "decision_reason_required");
  assert.equal(transitionInvoiceReview({ ...base, reviewStatus: "under_review" }, command({ toStatus: "needs_information", reason: "Need PO copy" })).ok, true);
});
test("prevents terminal-state reopening and unsupported payment transitions", () => {
  assert.equal(transitionInvoiceReview({ ...base, reviewStatus: "approved" }, command({ toStatus: "under_review" })).error, "transition_not_allowed");
  assert.equal(transitionInvoiceReview({ ...base, reviewStatus: "under_review" }, command({ toStatus: "paid" })).error, "unknown_review_status");
});
test("requires actor, tenant, invoice and valid timestamp", () => {
  assert.equal(transitionInvoiceReview(base, command({ actorId: "" })).error, "tenant_actor_invoice_required");
  assert.equal(transitionInvoiceReview(base, command({ at: "yesterday" })).error, "valid_timestamp_required");
});
test("creates audit event with allowlisted metadata only", () => {
  const result = createFinanceAuditEvent({ businessId: "biz-1", actorId: "u-1", eventType: "invoice_reviewed", resourceId: "inv-1", occurredAt: "2026-12-08T10:00:00.000Z", metadata: { toStatus: "approved", reasonCode: "checked", bankAccount: "secret" } });
  assert.equal(result.ok, true);
  assert.equal(result.event.metadata.toStatus, "approved");
  assert.equal("bankAccount" in result.event.metadata, false);
});
test("rejects incomplete audit event identity", () => {
  assert.equal(createFinanceAuditEvent({ businessId: "b" }).error, "audit_identity_fields_required");
});
