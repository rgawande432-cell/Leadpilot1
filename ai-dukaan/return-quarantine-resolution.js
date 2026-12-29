const resolutions = new Set(["release", "writeoff"]);

export function getQuarantineResolutionCapacity(disposition, existing = []) {
  if (!disposition?.id || disposition.disposition !== "quarantine") {
    return { valid: false, resolvedQuantity: 0, remainingQuantity: 0 };
  }
  const resolvedQuantity = existing
    .filter(row => row.disposition_id === disposition.id)
    .reduce((sum, row) => sum + Number(row.quantity || 0), 0);
  const remainingQuantity = Math.max(0, Number(disposition.quantity) - resolvedQuantity);
  return { valid: true, resolvedQuantity, remainingQuantity };
}

export function buildQuarantineResolutionPayload({
  businessId, disposition, lot, existing = [], quantity, resolution, reason,
  idempotencyKey, ownerConfirmed, today = new Date().toISOString().slice(0, 10)
}) {
  const capacity = getQuarantineResolutionCapacity(disposition, existing);
  const amount = Number(quantity);
  if (!businessId || !capacity.valid || !lot?.id || lot.id !== disposition.lot_id) {
    throw new Error("Original quarantine decision and expiry lot must match.");
  }
  if (ownerConfirmed !== true) throw new Error("Explicit owner confirmation is required.");
  if (!Number.isFinite(amount) || amount <= 0 || amount > capacity.remainingQuantity + 0.0000001) {
    throw new Error("Resolution quantity exceeds remaining quarantined quantity.");
  }
  if (!resolutions.has(resolution)) throw new Error("Choose release or write-off.");
  if (resolution === "release" && lot.expires_on < today) {
    throw new Error("Expired goods cannot be released into saleable FEFO inventory.");
  }
  if (resolution === "release" &&
      Number(lot.remaining_quantity) + amount > Number(lot.received_quantity) + 0.0000001) {
    throw new Error("Release exceeds original lot received quantity.");
  }
  if (typeof reason !== "string" || reason.trim().length < 1 || reason.trim().length > 500) {
    throw new Error("Enter a reason between 1 and 500 characters.");
  }
  if (typeof idempotencyKey !== "string" || idempotencyKey.length < 8 || idempotencyKey.length > 128) {
    throw new Error("A valid idempotency key is required.");
  }
  return {
    p_business_id: businessId, p_disposition_id: disposition.id, p_quantity: amount,
    p_resolution: resolution, p_reason: reason.trim(), p_idempotency_key: idempotencyKey,
    p_owner_confirmed: true
  };
}
