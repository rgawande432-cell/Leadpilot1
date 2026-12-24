const text = value => String(value ?? "").trim();
const normalized = value => text(value).normalize("NFKC").replace(/\s+/g, " ").toLocaleLowerCase("en-IN");
const numeric = value => {
  if (text(value) === "") return 0;
  const n = Number(value);
  return Number.isFinite(n) ? n : NaN;
};

export function parseCsvRows(source) {
  const input = String(source ?? "").replace(/^\uFEFF/, "");
  if (input.length > 1_000_000) return { ok: false, error: "CSV file exceeds the 1 MB safety limit.", rows: [] };
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') { field += '"'; i++; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"' && field === "") quoted = true;
    else if (char === ",") { row.push(field); field = ""; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some(cell => text(cell) !== "")) rows.push(row);
      row = [];
    } else field += char;
  }
  if (quoted) return { ok: false, error: "CSV contains an unclosed quoted field.", rows: [] };
  row.push(field);
  if (row.some(cell => text(cell) !== "")) rows.push(row);
  return { ok: true, rows };
}

export function prepareCatalogueImport(csv, { existingProducts = [], maxRows = 500 } = {}) {
  const parsed = parseCsvRows(csv);
  if (!parsed.ok) return { ok: false, error: parsed.error, validRows: [], invalidRows: [], duplicateRows: [] };
  if (parsed.rows.length < 2) return { ok: false, error: "Add a header row and at least one product.", validRows: [], invalidRows: [], duplicateRows: [] };
  const headers = parsed.rows[0].map(normalized);
  if (headers.some(header => !header) || new Set(headers).size !== headers.length) return { ok: false, error: "CSV headers must be non-empty and unique.", validRows: [], invalidRows: [], duplicateRows: [] };
  const required = ["name", "base_unit"];
  const missing = required.filter(key => !headers.includes(key));
  if (missing.length) return { ok: false, error: "Missing required columns: " + missing.join(", "), validRows: [], invalidRows: [], duplicateRows: [] };
  const records = parsed.rows.slice(1);
  if (records.length > maxRows) return { ok: false, error: "Import is limited to " + maxRows + " product rows per file.", validRows: [], invalidRows: [], duplicateRows: [] };
  const seenSkus = new Set(), seenNames = new Set();
  for (const product of existingProducts) {
    if (text(product.sku)) seenSkus.add(normalized(product.sku));
    seenNames.add(normalized(product.name) + "|" + normalized(product.base_unit));
  }
  const validRows = [], invalidRows = [], duplicateRows = [];
  records.forEach((cells, index) => {
    const item = Object.fromEntries(headers.map((header, i) => [header, text(cells[i])]));
    const rowNumber = index + 2;
    const name = text(item.name), unit = text(item.base_unit), sku = text(item.sku);
    const selling = numeric(item.selling_price), cost = numeric(item.cost_price), reorder = numeric(item.reorder_level);
    const errors = [];
    if (cells.slice(headers.length).some(cell => text(cell))) errors.push("row has values beyond the declared CSV columns");
    if (!name || name.length > 180) errors.push("name is required and must be at most 180 characters");
    if (!unit || unit.length > 32) errors.push("base_unit is required and must be at most 32 characters");
    if (!sku) errors.push("sku is required for safe bulk import; use a unique SKU per product");
    if (sku.length > 120) errors.push("sku must be at most 120 characters");
    if (text(item.description).length > 4000) errors.push("description must be at most 4000 characters");
    if (![selling, cost].every(n => Number.isFinite(n) && n >= 0 && Math.round(n * 100) === n * 100)) errors.push("prices must be non-negative values with at most 2 decimals");
    if (!Number.isFinite(reorder) || reorder < 0 || Math.round(reorder * 1000) !== reorder * 1000) errors.push("reorder_level must be non-negative with at most 3 decimals");
    if (errors.length) { invalidRows.push({ row: rowNumber, errors }); return; }
    const skuKey = normalized(sku), nameKey = normalized(name) + "|" + normalized(unit);
    if ((skuKey && seenSkus.has(skuKey)) || seenNames.has(nameKey)) {
      duplicateRows.push({ row: rowNumber, name, sku, reason: skuKey ? "SKU already exists in this file or catalogue" : "Same product name and unit already exists without a SKU" });
      return;
    }
    if (skuKey) seenSkus.add(skuKey);
    seenNames.add(nameKey);
    validRows.push({
      name, sku: sku || null, description: text(item.description),
      base_unit: unit, selling_price: selling, cost_price: cost, reorder_level: reorder,
      is_active: true
    });
  });
  return { ok: true, totalRows: records.length, validRows, invalidRows, duplicateRows };
}

export function buildShopOnboardingLocation({ name, locationType = "shop" } = {}) {
  const cleanName = text(name);
  const allowed = ["shop", "warehouse", "vehicle", "other"];
  if (cleanName.length < 2 || cleanName.length > 120) return { ok: false, error: "Location name must be 2–120 characters." };
  if (!allowed.includes(locationType)) return { ok: false, error: "Choose a supported location type." };
  return { ok: true, location: { name: cleanName, location_type: locationType, is_active: true }, requiresOwnerApproval: true };
}

export function buildLocationTransferDraft({ product, fromLocation, toLocation, quantity, sourceQuantity } = {}) {
  const amount = numeric(quantity), available = numeric(sourceQuantity);
  if (!product?.id || !fromLocation?.id || !toLocation?.id) return { ok: false, error: "Choose a product and both stock locations." };
  if (fromLocation.id === toLocation.id) return { ok: false, error: "Source and destination locations must be different." };
  if (!Number.isFinite(amount) || amount <= 0 || Math.round(amount * 1000) !== amount * 1000) return { ok: false, error: "Transfer quantity must be positive with at most 3 decimals." };
  if (!Number.isFinite(available) || amount > available) return { ok: false, error: "Transfer exceeds available source stock." };
  return {
    ok: true, status: "awaiting_owner_review", safeToPost: false,
    reason: "Atomic cross-location transfer posting is not available in the current approved database functions.",
    draft: { productId: product.id, productName: product.name, unit: product.base_unit, fromLocationId: fromLocation.id, fromLocationName: fromLocation.name, toLocationId: toLocation.id, toLocationName: toLocation.name, quantity: amount },
  };
}
