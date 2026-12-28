import test from "node:test";
import assert from "node:assert/strict";
import { buildFinanceReviewQueue } from "../../leadpilot/enterprise/finance-review-queue.js";

const now = "2026-12-08T12:00:00.000Z";
test("prioritizes overdue and high-risk invoices", () => {
  const result = buildFinanceReviewQueue([
    { id: "clear", reviewStatus: "imported", dueDate: "2026-12-20", flags: [] },
    { id: "risk", reviewStatus: "under_review", dueDate: "2026-12-20", flags: [{ code: "duplicate", severity: "high", evidence: "Possible duplicate" }] },
    { id: "late", reviewStatus: "imported", dueDate: "2026-12-01", flags: [] }
  ], { now });
  assert.equal(result.ok, true);
  assert.deepEqual(result.items.map(x => x.invoiceId), ["late", "risk", "clear"]);
  assert.equal(result.counts.overdue, 1);
  assert.equal(result.counts.highRisk, 1);
});
test("excludes terminal states and bounds evidence", () => {
  const result = buildFinanceReviewQueue([
    { id: "approved", reviewStatus: "approved" },
    { id: "open", reviewStatus: "imported", flags: [{ code: "x", severity: "review", evidence: "e".repeat(500) }] }
  ], { now, limit: 1 });
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].flags[0].evidence.length, 300);
  assert.equal(result.counts.total, 1);
});
test("validates inputs and reports truncation", () => {
  assert.equal(buildFinanceReviewQueue({}, { now }).error, "records_must_be_array");
  assert.equal(buildFinanceReviewQueue([], { now: "bad" }).error, "valid_now_required");
  const many = Array.from({ length: 3 }, (_, i) => ({ id: String(i), reviewStatus: "imported" }));
  assert.equal(buildFinanceReviewQueue(many, { now, limit: 2 }).truncated, true);
});
test("never proposes payment actions", () => {
  assert.equal(buildFinanceReviewQueue([{ id: "1", reviewStatus: "imported" }], { now }).paymentAction, "none");
});
