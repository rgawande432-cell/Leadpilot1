import test from "node:test";
import assert from "node:assert/strict";
import { importInvoiceWorksheet } from "../../leadpilot/enterprise/finance-spreadsheet-import.js";

const headers = ["Vendor", "Invoice No", "Invoice Date", "Currency", "Subtotal", "Tax", "Total"];
test("maps worksheet columns and converts Excel serial dates", () => {
  const result = importInvoiceWorksheet([headers, ["Acme", "A-1", 46357, "INR", 100, 18, 118]]);
  assert.equal(result.status, "review_required");
  assert.equal(result.rows[0].invoice.issueDate, "2026-12-01");
  assert.equal(result.rows[0].invoice.totalCents, 11800);
});
test("rejects formula cells instead of evaluating or trusting them", () => {
  const result = importInvoiceWorksheet([headers, ["Acme", "A-1", 46357, "INR", 100, 18, { f: "SUM(E2:F2)", v: 118 }]]);
  assert.equal(result.rows[0].status, "high");
  assert.equal(result.rows[0].flags[0].code, "formula_cell_rejected");
});
test("accepts decoded cell objects with literal values", () => {
  const result = importInvoiceWorksheet([headers, [{ v: "Acme" }, { v: "A-1" }, { v: 46357 }, { v: "INR" }, { v: 100 }, { v: 18 }, { v: 118 }]]);
  assert.equal(result.rows[0].invoice.vendorName, "Acme");
});
test("rejects worksheets missing required identifying columns", () => {
  const result = importInvoiceWorksheet([["Name", "Amount"], ["Acme", 118]]);
  assert.equal(result.status, "invalid");
  assert.equal(result.errors[0].code, "required_headers_missing");
});
test("enforces worksheet row and column bounds", () => {
  assert.equal(importInvoiceWorksheet([headers, ...Array.from({ length: 5001 }, () => ["A", "B", 46357, "INR", 1, 0, 1])]).errors[0].code, "row_limit_exceeded");
  assert.equal(importInvoiceWorksheet([Array(81).fill("x"), ["x"]]).errors[0].code, "column_limit_exceeded");
});
test("preserves discrepancy evidence and never triggers payment", () => {
  const result = importInvoiceWorksheet([headers, ["Acme", "A-1", 46357, "INR", 100, 18, 999]]);
  assert.equal(result.rows[0].status, "high");
  assert.ok(result.rows[0].flags.some(flag => flag.code === "total_math_mismatch"));
  assert.equal(result.rows[0].paymentAction, "none");
});
test("returns a stable error for empty worksheet", () => {
  assert.equal(importInvoiceWorksheet([]).errors[0].code, "worksheet_has_no_invoice_rows");
});
