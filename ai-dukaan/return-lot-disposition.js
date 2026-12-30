const dispositions = new Set(["restock", "quarantine", "damage"]);

export function getReturnLotDispositionCapacity(returnItem, allocation, existing = []) {
  if (!returnItem?.id || !allocation?.id ||
      returnItem.original_sale_item_id !== allocation.sale_item_id ||
      returnItem.product_id !== allocation.product_id) {
    return { valid: false, maxQuantity: 0, remainingReturnQuantity: 0, remainingAllocationQuantity: 0 };
  }
  const sum = (rows, predicate) => rows
    .filter(predicate)
    .reduce((total, row) => total + Number(row.quantity || 0), 0);
  const returned = sum(existing, row => row.return_item_id === returnItem.id);
  const allocated = sum(existing, row => row.allocation_id === allocation.id);
  const remainingReturnQuantity = Math.max(0, Number(returnItem.quantity) - returned);
  const remainingAllocationQuantity = Math.max(0, Number(allocation.quantity) - allocated);
  return {
    valid: true,
    remainingReturnQuantity,
    remainingAllocationQuantity,
    maxQuantity: Math.min(remainingReturnQuantity, remainingAllocationQuantity)
  };
}

export function buildReturnLotDispositionPayload({
  businessId, returnItem, allocation, lot, existing = [], quantity,
  disposition, reason, idempotencyKey, ownerConfirmed, today = new Date().toISOString().slice(0, 10)
}) {
  const capacity = getReturnLotDispositionCapacity(returnItem, allocation, existing);
  const amount = Number(quantity);
  if (!businessId || !returnItem?.id || !allocation?.id || !lot?.id ||
      !capacity.valid || allocation.lot_id !== lot.id ||
      allocation.sale_id == null || allocation.location_id == null) {
    throw new Error("Return item, original sale allocation and expiry lot must match.");
  }
  if (ownerConfirmed !== true) throw new Error("Explicit owner confirmation is required.");
  if (!Number.isFinite(amount) || amount <= 0 || amount > capacity.maxQuantity + 0.0000001) {
    throw new Error("Disposition quantity exceeds the remaining returned or original lot allocation.");
  }
  if (!dispositions.has(disposition)) throw new Error("Choose restock, quarantine or damage.");
  if (disposition === "restock" && lot.expires_on < today) {
    throw new Error("Expired goods cannot be restocked into saleable FEFO inventory.");
  }
  if (typeof reason !== "string" || reason.trim().length < 1 || reason.trim().length > 500) {
    throw new Error("Enter a reason between 1 and 500 characters.");
  }
  if (typeof idempotencyKey !== "string" || idempotencyKey.length < 8 || idempotencyKey.length > 128) {
    throw new Error("A valid idempotency key is required.");
  }
  return {
    p_business_id: businessId,
    p_return_item_id: returnItem.id,
    p_allocation_id: allocation.id,
    p_quantity: amount,
    p_disposition: disposition,
    p_reason: reason.trim(),
    p_idempotency_key: idempotencyKey,
    p_owner_confirmed: true
  };
}
