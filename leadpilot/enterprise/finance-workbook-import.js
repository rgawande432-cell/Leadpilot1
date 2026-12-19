/**
 * UrbanLeads Finance — multi-sheet workbook adapter.
 * Input must be a workbook object already decoded by an approved XLSX parser.
 * This module does not parse ZIP/XLSX bytes or execute macros/formulas.
 */
import { importInvoiceWorksheet } from "./finance-spreadsheet-import.js";

const MAX_SHEETS = 20;
const MAX_TOTAL_ROWS = 10000;
const MAX_SHEET_NAME = 80;

const invalid = code => ({
  status: "invalid",
  sheets: [],
  rows: [],
  errors: [{ code }],
  summary: { sheets: 0, total: 0, clear: 0, review: 0, high: 0 }
});

function toExistingInvoice(invoice) {
  return {
    vendor_name: invoice.vendorName,
    invoice_number: invoice.invoiceNumber,
    issue_date: invoice.issueDate,
    due_date: invoice.dueDate,
    currency: invoice.currency,
    subtotal: invoice.subtotalCents === null ? "" : invoice.subtotalCents / 100,
    tax_amount: invoice.taxCents === null ? "" : invoice.taxCents / 100,
    shipping_amount: invoice.shippingCents === null ? "" : invoice.shippingCents / 100,
    discount_amount: invoice.discountCents === null ? "" : invoice.discountCents / 100,
    total_amount: invoice.totalCents === null ? "" : invoice.totalCents / 100,
    purchase_order_number: invoice.purchaseOrderNumber
  };
}

export function importInvoiceWorkbook(workbook, options = {}) {
  if (!workbook || typeof workbook !== "object" || !Array.isArray(workbook.SheetNames) || !workbook.Sheets) {
    return invalid("invalid_decoded_workbook");
  }
  const names = workbook.SheetNames;
  if (!names.length) return invalid("workbook_has_no_sheets");
  if (names.length > MAX_SHEETS) return invalid("sheet_limit_exceeded");
  if (names.some(name => typeof name !== "string" || !name.trim() || name.length > MAX_SHEET_NAME)) {
    return invalid("invalid_sheet_name");
  }
  if (new Set(names).size !== names.length) return invalid("duplicate_sheet_name");

  const visible = options.includeHiddenSheets === true
    ? names
    : names.filter(name => workbook.Workbook?.Sheets?.find(sheet => sheet.name === name)?.Hidden !== 1);
  const sheets = [];
  const allRows = [];
  const priorInvoices = [...(Array.isArray(options.existingInvoices) ? options.existingInvoices : [])];
  let totalRows = 0;

  for (const name of visible) {
    const sheet = workbook.Sheets[name];
    const matrix = sheet?.rows;
    if (!Array.isArray(matrix)) {
      sheets.push({ sheetName: name, status: "skipped", errors: [{ code: "sheet_rows_missing" }], summary: { total: 0, clear: 0, review: 0, high: 0 } });
      continue;
    }
    totalRows += Math.max(0, matrix.length - 1);
    if (totalRows > MAX_TOTAL_ROWS) return invalid("workbook_row_limit_exceeded");

    const result = importInvoiceWorksheet(matrix, { existingInvoices: priorInvoices });
    sheets.push({ sheetName: name, status: result.status, errors: result.errors, summary: result.summary });
    for (const row of result.rows) {
      const enriched = { ...row, sheetName: name };
      allRows.push(enriched);
      if (row.invoice) priorInvoices.push(toExistingInvoice(row.invoice));
    }
  }

  if (!sheets.length) return invalid("no_visible_sheets");
  const summary = {
    sheets: sheets.length,
    total: allRows.length,
    clear: allRows.filter(row => row.status === "clear").length,
    review: allRows.filter(row => row.status === "review").length,
    high: allRows.filter(row => row.status === "high").length
  };
  return {
    status: "review_required",
    sheets,
    rows: allRows,
    errors: [],
    summary,
    disclaimer: "Workbook must be decoded by a vetted XLSX parser before this adapter. Hidden sheets are skipped by default, formulas are rejected by the worksheet adapter, and no records or payments are created."
  };
}
