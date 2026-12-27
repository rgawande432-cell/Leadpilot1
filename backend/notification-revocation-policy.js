// Policy contract for a future transactional delivery outbox.
// This does not send, cancel, or mutate database rows by itself.
(function (root) {
  function onSupplierOptOut(delivery) {
    const status = String(delivery?.status || "").toLowerCase();
    if (["queued", "pending", "retry_wait"].includes(status) && !delivery?.providerReceiptId) {
      return { action: "cancel_unsent", nextStatus: "cancelled", preserveHistory: true };
    }
    if (status === "sending") {
      return { action: "block_next_attempt_and_reconcile", nextStatus: "revocation_review", preserveHistory: true };
    }
    return { action: "preserve_delivery_history", nextStatus: status || "unknown", preserveHistory: true };
  }
  root.UrbanLeadsNotificationRevocationPolicy = Object.freeze({ onSupplierOptOut });
})(globalThis);
