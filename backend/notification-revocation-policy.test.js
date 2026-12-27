import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const sandbox = { globalThis: {} };
vm.runInNewContext(readFileSync(new URL("./notification-revocation-policy.js", import.meta.url), "utf8"), sandbox);
const policy = sandbox.globalThis.UrbanLeadsNotificationRevocationPolicy;

test("supplier opt-out cancels queued unsent deliveries but preserves history", () => {
  assert.deepEqual(JSON.parse(JSON.stringify(policy.onSupplierOptOut({ status: "queued" }))), {
    action: "cancel_unsent", nextStatus: "cancelled", preserveHistory: true
  });
  assert.deepEqual(JSON.parse(JSON.stringify(policy.onSupplierOptOut({ status: "retry_wait" }))), {
    action: "cancel_unsent", nextStatus: "cancelled", preserveHistory: true
  });
});

test("supplier opt-out does not rewrite an in-flight send as cancelled", () => {
  assert.deepEqual(JSON.parse(JSON.stringify(policy.onSupplierOptOut({ status: "sending" }))), {
    action: "block_next_attempt_and_reconcile", nextStatus: "revocation_review", preserveHistory: true
  });
});

test("supplier opt-out preserves provider-accepted and delivered history", () => {
  for (const status of ["accepted", "sent", "delivered", "failed_terminal", "cancelled"]) {
    const result = policy.onSupplierOptOut({ status, providerReceiptId: status === "accepted" ? "receipt-1" : undefined });
    assert.equal(result.action, "preserve_delivery_history");
    assert.equal(result.nextStatus, status);
    assert.equal(result.preserveHistory, true);
  }
});

test("unknown states fail safe by preserving history rather than assuming unsent", () => {
  assert.equal(policy.onSupplierOptOut({ status: "mystery" }).action, "preserve_delivery_history");
});
