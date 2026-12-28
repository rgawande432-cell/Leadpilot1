import test from "node:test";
import assert from "node:assert/strict";
import { importInvoiceWorkbook } from "../../leadpilot/enterprise/finance-workbook-import.js";

const header = ["Vendor", "Invoice No", "Invoice Date", "Currency", "Subtotal", "Tax", "Total"];
const workbook = sheets => ({ SheetNames: Object.keys(sheets), Sheets: Object.fromEntries(Object.entries(sheets).map(([name, rows]) => [name, { rows }])) });

test("imports multiple visible sheets and preserves sheet provenance", () => {
  const result = importInvoiceWorkbook(workbook({
    January: [header, ["Acme", "A-1", 46357, "INR", 100, 18, 118]],
    February: [header, ["Beta", "B-1", 46358, "INR", 200, 36, 236]]
  }));
  assert.equal(result.status, "review_required");
  assert.equal(result.summary.sheets, 2);
  assert.equal(result.summary.total, 2);
  assert.equal(result.rows[1].sheetName, "February");
});
test("detects duplicate invoice across sheets in the same workbook", () => {
  const result = importInvoiceWorkbook(workbook({
    First: [header, ["Acme", "INV-1", 46357, "INR", 100, 18, 118]],
    Second: [header, ["Acme", "INV-1", 46358, "INR", 100, 18, 118]]
  }));
  assert.ok(result.rows[1].flags.some(flag => flag.code === "possible_duplicate_invoice"));
  assert.equal(result.rows[1].status, "high");
});
test("skips hidden sheets unless explicitly included", () => {
  const input = workbook({ Visible: [header, ["Acme", "A-1", 46357, "INR", 100, 18, 118]], Hidden: [header, ["Beta", "B-1", 46358, "INR", 200, 36, 236]] });
  input.Workbook = { Sheets: [{ name: "Visible", Hidden: 0 }, { name: "Hidden", Hidden: 1 }] };
  const result = importInvoiceWorkbook(input);
  assert.equal(result.summary.sheets, 1);
  assert.equal(result.rows[0].sheetName, "Visible");
});
test("rejects malformed workbook objects and empty workbooks", () => {
  assert.equal(importInvoiceWorkbook(null).errors[0].code, "invalid_decoded_workbook");
  assert.equal(importInvoiceWorkbook({ SheetNames: [], Sheets: {} }).errors[0].code, "workbook_has_no_sheets");
});
test("enforces sheet count and duplicate-name constraints", () => {
  assert.equal(importInvoiceWorkbook({ SheetNames: Array(21).fill(0).map((_, i) => "S" + i), Sheets: {} }).errors[0].code, "sheet_limit_exceeded");
  assert.equal(importInvoiceWorkbook({ SheetNames: ["Same", "Same"], Sheets: {} }).errors[0].code, "duplicate_sheet_name");
});
test("enforces total workbook row limit", () => {
  const rows = [header, ...Array.from({ length: 5000 }, () => ["A", "B", 46357, "INR", 1, 0, 1])];
  const result = importInvoiceWorkbook(workbook({ One: rows, Two: rows }));
  assert.equal(result.errors[0].code, "workbook_row_limit_exceeded");
});
test("does not create payment actions", () => {
  const result = importInvoiceWorkbook(workbook({ Invoices: [header, ["Acme", "A-1", 46357, "INR", 100, 18, 118]] }));
  assert.equal(result.rows[0].paymentAction, "none");
});
