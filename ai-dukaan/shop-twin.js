import {buildQuarantineInventorySummary} from "./inventory-intelligence.js";

const nonNegative = value => Math.max(0, number(value));

const number = value => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

export function buildShopTwinSnapshot({ products = [], locations = [], suppliers = [], balances = [], movements = [], quarantineDispositions = [], quarantineResolutions = [], expiryLots = [], today = new Date().toISOString().slice(0,10) } = {}) {
  const quarantine = buildQuarantineInventorySummary({dispositions:quarantineDispositions,resolutions:quarantineResolutions,today});
  const fefoByLocation = new Map();
  const trackedLots = new Set();
  for (const lot of Array.isArray(expiryLots) ? expiryLots : []) {
    const k = `${lot.product_id}|${lot.location_id}`;
    trackedLots.add(k);
    if (String(lot.expires_on || "") >= today) fefoByLocation.set(k,(fefoByLocation.get(k)||0)+nonNegative(lot.remaining_quantity));
  }
  const productById = new Map(products.map(product => [product.id, product]));
  const locationById = new Map(locations.map(location => [location.id, location]));
  const inventory = balances.map(balance => {
    const product = productById.get(balance.product_id);
    const location = locationById.get(balance.location_id);
    const ledgerQuantity = nonNegative(balance.quantity);
    const quarantinedQuantity = nonNegative(quarantine.byLocation.get(`${balance.product_id}|${balance.location_id}`));
    const unquarantinedQuantity = Math.max(0,ledgerQuantity-quarantinedQuantity);
    const k = `${balance.product_id}|${balance.location_id}`;
    const isExpiryTracked = trackedLots.has(k);
    const fefoSaleableQuantity = isExpiryTracked ? nonNegative(fefoByLocation.get(k)) : null;
    const quantity = isExpiryTracked ? Math.min(unquarantinedQuantity,fefoSaleableQuantity) : unquarantinedQuantity;
    const reorderLevel = nonNegative(product?.reorder_level);
    return {
      productId: balance.product_id,
      locationId: balance.location_id,
      productName: product?.name || "Unknown product",
      sku: product?.sku || "",
      unit: product?.base_unit || "",
      locationName: location?.name || "Unknown location",
      quantity,
      ledgerQuantity,
      quarantinedQuantity,
      fefoSaleableQuantity,
      isExpiryTracked,
      reorderLevel,
      estimatedCostValue: quantity * nonNegative(product?.cost_price),
      isLowStock: reorderLevel > 0 && quantity <= reorderLevel,
      updatedAt: balance.updated_at || null
    };
  }).sort((a, b) => a.productName.localeCompare(b.productName) || a.locationName.localeCompare(b.locationName));

  const recentMovements = [...(Array.isArray(movements) ? movements : [])]
    .sort((a, b) => {
      const aTime = Date.parse(a?.created_at || "");
      const bTime = Date.parse(b?.created_at || "");
      return (Number.isFinite(bTime) ? bTime : 0) - (Number.isFinite(aTime) ? aTime : 0);
    }).slice(0, 15).map(movement => ({
    productName: productById.get(movement.product_id)?.name || "Unknown product",
    locationName: locationById.get(movement.location_id)?.name || "Unknown location",
    type: movement.movement_type || "stock movement",
    delta: number(movement.quantity_delta),
    unit: movement.unit || productById.get(movement.product_id)?.base_unit || "",
    createdAt: movement.created_at || null
  }));

  return {
    productCount: products.length,
    supplierCount: suppliers.length,
    locationCount: locations.length,
    stockedLines: inventory.filter(line => line.quantity > 0).length,
    lowStockLines: inventory.filter(line => line.isLowStock).length,
    estimatedInventoryCost: inventory.reduce((sum, line) => sum + line.estimatedCostValue, 0),
    quarantinedUnits: inventory.reduce((sum,line)=>sum+line.quarantinedQuantity,0),
    saleableUnits: inventory.reduce((sum,line)=>sum+line.quantity,0),
    inventory,
    recentMovements
  };
}

export function renderShopTwinSnapshot(root, snapshot, documentRef = document) {
  root.replaceChildren();
  const metrics = [
    ["Active products", snapshot.productCount],
    ["Suppliers", snapshot.supplierCount],
    ["Stock locations", snapshot.locationCount],
    ["Stocked product/location lines", snapshot.stockedLines],
    ["Saleable units", snapshot.saleableUnits],
    ["Quarantined units (not saleable)", snapshot.quarantinedUnits],
    ["Low-stock lines", snapshot.lowStockLines],
    ["Estimated stock cost", "₹" + snapshot.estimatedInventoryCost.toFixed(2)]
  ];
  const grid = documentRef.createElement("div");
  grid.className = "grid";
  for (const [label, value] of metrics) {
    const item = documentRef.createElement("div");
    item.className = "preview";
    const name = documentRef.createElement("p");
    name.textContent = label;
    const amount = documentRef.createElement("strong");
    amount.textContent = String(value);
    item.append(name, amount);
    grid.append(item);
  }
  root.append(grid);

  const inventoryHeading = documentRef.createElement("h3");
  inventoryHeading.textContent = "Inventory by product and location";
  root.append(inventoryHeading);
  if (!snapshot.inventory.length) {
    const empty = documentRef.createElement("p");
    empty.textContent = "No stock balances recorded yet.";
    root.append(empty);
  }
  for (const line of snapshot.inventory.slice(0, 30)) {
    const row = documentRef.createElement("p");
    row.textContent = line.productName + (line.sku ? " · SKU " + line.sku : "") +
      " · " + line.locationName + " · saleable " + line.quantity + " " + line.unit +
      (line.quarantinedQuantity ? " · quarantined " + line.quarantinedQuantity : "") +
      (line.isExpiryTracked ? " · FEFO saleable " + line.fefoSaleableQuantity : "") +
      " · ledger " + line.ledgerQuantity + (line.isLowStock ? " · Reorder watch" : "");
    root.append(row);
  }

  const movementHeading = documentRef.createElement("h3");
  movementHeading.textContent = "Recent stock ledger";
  root.append(movementHeading);
  if (!snapshot.recentMovements.length) {
    const empty = documentRef.createElement("p");
    empty.textContent = "No stock movements recorded yet.";
    root.append(empty);
  }
  for (const movement of snapshot.recentMovements) {
    const row = documentRef.createElement("p");
    const sign = movement.delta > 0 ? "+" : "";
    row.textContent = movement.productName + " · " + movement.locationName +
      " · " + movement.type + " · " + sign + movement.delta + " " + movement.unit +
      (movement.createdAt ? " · " + new Date(movement.createdAt).toLocaleString() : "");
    root.append(row);
  }
}
