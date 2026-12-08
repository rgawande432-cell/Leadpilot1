/**
 * UrbanLeads Finance — safe worksheet-row adapter.
 * Accepts rows already decoded by a vetted XLSX parser (not raw XLSX bytes).
 * Rejects formula cells and bounds worksheet dimensions before analysis.
 */
import { analyseInvoice } from "./finance-intelligence.js";

const MAX_ROWS = 5000;
const MAX_COLUMNS = 80;
const HEADER_ALIASES = {
  vendor_name: ["vendor", "vendor_name", "supplier", "supplier_name"],
  invoice_number: ["invoice", "invoice_no", "invoice_number", "bill_no"],
  issue_date: ["date", "invoice_date", "issue_date"],
  due_date: ["due_date", "payment_due_date"],
  currency: ["currency", "currency_code"],
  subtotal: ["subtotal", "sub_total", "taxable_amount"],
  tax_amount: ["tax", "tax_amount", "gst", "gst_amount"],
  shipping_amount: ["shipping", "shipping_amount", "freight"],
  discount_amount: ["discount", "discount_amount"],
  total_amount: ["total", "grand_total", "total_amount", "invoice_total"],
  purchase_order_number: ["po", "po_no", "po_number", "purchase_order", "purchase_order_number"]
};
const normalizeHeader = value => String(value ?? "").trim().toLowerCase().replace(/[\\s-]+/g, "_");

function excelDate(value) {
  if (value instanceof Date && Number.isFinite(value.getTime())) return value.toISOString().slice(0, 10);
  if (typeof value === "number" && Number.isFinite(value) && value >= 1 && value <= 100000) {
    const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86400000);
    return date.toISOString().slice(0, 10);
  }
  return String(value ?? "").trim();
}
function isFormulaCell(cell) {
  return Boolean(cell && typeof cell === "object" && (cell.f || cell.formula));
}
function cellValue(cell) {
  if (isFormulaCell(cell)) return { formula: true };
  if (cell && typeof cell === "object" && Object.hasOwn(cell, "v")) return { value: cell.v };
  return { value: cell };
}

export function importInvoiceWorksheet(rows, options = {}) {
  const invalid = code => ({ status: "invalid", rows: [], errors: [{ code }], summary: { total: 0, clear: 0, review: 0, high: 0 } });
  if (!Array.isArray(rows) || rows.length < 2) return invalid("worksheet_has_no_invoice_rows");
  if (rows.length > MAX_ROWS + 1) return invalid("row_limit_exceeded");
  if (rows.some(row => !Array.isArray(row) || row.length > MAX_COLUMNS)) return invalid("column_limit_exceeded");

  const headers = rows[0].map(normalizeHeader);
  const mapping = {};
  for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
    const index = headers.findIndex(header => aliases.includes(header));
    if (index >= 0) mapping[field] = index;
  }
  if (!("vendor_name" in mapping) || !("invoice_number" in mapping) || !("total_amount" in mapping)) {
    return invalid("required_headers_missing");
  }

  const imported = rows.slice(1).map((row, index) => {
    const invoice = {};
    const formulaFields = [];
    for (const field of Object.keys(HEADER_ALIASES)) {
      const raw = mapping[field] === undefined ? "" : row[mapping[field]];
      const parsed = cellValue(raw);
      if (parsed.formula) formulaFields.push(field);
      else invoice[field] = field === "issue_date" || field === "due_date" ? excelDate(parsed.value) : String(parsed.value ?? "").trim();
    }
    if (formulaFields.length) {
      return { rowNumber: index + 2, invoice: null, status: "high", flags: [{ code: "formula_cell_rejected", severity: "high", evidence: "Formula cells are not evaluated or trusted during invoice import.", fields: formulaFields }], decision: "human_review_required", paymentAction: "none" };
    }
    const result = analyseInvoice(invoice, options.existingInvoices || []);
    return { rowNumber: index + 2, invoice: result.invoice, status: result.status, flags: result.flags, decision: result.decision, paymentAction: "none" };
  });
  const summary = {
    total: imported.length,
    clear: imported.filter(row => row.status === "clear").length,
    review: imported.filter(row => row.status === "review").length,
    high: imported.filter(row => row.status === "high").length
  };
  return {
    status: "review_required",
    rows: imported,
    errors: [],
    summary,
    disclaimer: "Worksheet rows must come from a vetted XLSX parser. Formula cells are rejected, imported values are untrusted, and no records are saved or payments initiated."
  };
}
