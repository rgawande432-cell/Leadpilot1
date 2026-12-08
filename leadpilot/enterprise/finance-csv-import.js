/**
 * UrbanLeads Enterprise Finance — bounded CSV invoice intake.
 * Converts user-supplied tabular data into review candidates only.
 * No file-system access, persistence, OCR, network calls or payment actions.
 */
import { analyseInvoice } from "./finance-intelligence.js";

const MAX_CHARS = 2_000_000;
const MAX_ROWS = 5_000;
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
const key = (value) => String(value ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");

function parseCsvRecords(source) {
  const records = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"' && source[i + 1] === '"') { field += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"' && field.length === 0) quoted = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && source[i + 1] === "\n") i += 1;
      row.push(field); field = "";
      if (row.some(cell => String(cell).trim() !== "")) records.push(row);
      row = [];
      if (records.length > MAX_ROWS + 1) throw new Error("row_limit_exceeded");
    } else field += ch;
  }
  if (quoted) throw new Error("unterminated_quoted_field");
  row.push(field);
  if (row.some(cell => String(cell).trim() !== "")) records.push(row);
  if (records.length > MAX_ROWS + 1) throw new Error("row_limit_exceeded");
  return records;
}

function resolveHeaders(headers) {
  const normalized = headers.map(key);
  if (normalized.length > MAX_COLUMNS) throw new Error("column_limit_exceeded");
  const mapping = {};
  for (const [target, aliases] of Object.entries(HEADER_ALIASES)) {
    const index = normalized.findIndex(header => aliases.includes(header));
    if (index >= 0) mapping[target] = index;
  }
  if (!("vendor_name" in mapping) || !("invoice_number" in mapping) || !("total_amount" in mapping)) {
    throw new Error("required_headers_missing");
  }
  return mapping;
}

export function importInvoiceCsv(source, options = {}) {
  const csv = String(source ?? "").replace(/^\uFEFF/, "");
  if (!csv.trim()) return { status: "invalid", rows: [], errors: [{ code: "empty_file", row: 0 }], summary: { total: 0, clear: 0, review: 0, high: 0 } };
  if (csv.length > MAX_CHARS) return { status: "invalid", rows: [], errors: [{ code: "file_too_large", row: 0 }], summary: { total: 0, clear: 0, review: 0, high: 0 } };
  let records;
  try { records = parseCsvRecords(csv); }
  catch (error) { return { status: "invalid", rows: [], errors: [{ code: error.message || "csv_parse_error", row: 0 }], summary: { total: 0, clear: 0, review: 0, high: 0 } }; }
  if (records.length < 2) return { status: "invalid", rows: [], errors: [{ code: "no_invoice_rows", row: 0 }], summary: { total: 0, clear: 0, review: 0, high: 0 } };
  let mapping;
  try { mapping = resolveHeaders(records[0]); }
  catch (error) { return { status: "invalid", rows: [], errors: [{ code: error.message || "invalid_headers", row: 1 }], summary: { total: 0, clear: 0, review: 0, high: 0 } }; }
  const rows = records.slice(1).map((cells, index) => {
    const value = (field) => mapping[field] === undefined ? "" : String(cells[mapping[field]] ?? "").trim();
    const invoice = Object.fromEntries(Object.keys(HEADER_ALIASES).map(field => [field, value(field)]));
    const analysis = analyseInvoice(invoice, options.existingInvoices || []);
    return { rowNumber: index + 2, invoice: analysis.invoice, status: analysis.status, flags: analysis.flags, decision: analysis.decision, paymentAction: "none" };
  });
  const summary = { total: rows.length, clear: rows.filter(row => row.status === "clear").length, review: rows.filter(row => row.status === "review").length, high: rows.filter(row => row.status === "high").length };
  return { status: "review_required", rows, errors: [], summary, disclaimer: "CSV values are untrusted import data. Review every invoice and verify source documents before approval. No records were saved and no payment action was taken." };
}
