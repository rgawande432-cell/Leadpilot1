import test from "node:test";
import assert from "node:assert/strict";
import { importInvoiceCsv } from "../../leadpilot/enterprise/finance-csv-import.js";

const header = "vendor_name,invoice_number,issue_date,currency,subtotal,tax_amount,total_amount";
test("imports quoted CSV values and produces review-only invoice candidates", () => {
  const result = importInvoiceCsv(header + '\n"Acme, Supplies","INV-1",2026-12-01,INR,100,18,118');
  assert.equal(result.status, "review_required");
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].invoice.vendorName, "Acme, Supplies");
  assert.equal(result.rows[0].paymentAction, "none");
});
test("supports escaped quotes and embedded newlines in CSV cells", () => {
  const result = importInvoiceCsv(header + '\n"Acme ""North""\nBranch",INV-2,2026-12-01,INR,100,18,118');
  assert.match(result.rows[0].invoice.vendorName, /Acme "North"\nBranch/);
});
test("maps common supplier and bill aliases", () => {
  const result = importInvoiceCsv("supplier,bill_no,date,grand_total\nVendor A,B-1,2026-12-01,250");
  assert.equal(result.rows[0].invoice.vendorName, "Vendor A");
  assert.equal(result.rows[0].invoice.invoiceNumber, "B-1");
  assert.equal(result.rows[0].invoice.totalCents, 25000);
});
test("rejects files without required headers", () => {
  const result = importInvoiceCsv("name,amount\nA,10");
  assert.equal(result.status, "invalid");
  assert.equal(result.errors[0].code, "required_headers_missing");
});
test("rejects unterminated quoted fields", () => {
  const result = importInvoiceCsv(header + '\n"Vendor,INV-1,2026-12-01,INR,100,18,118');
  assert.equal(result.errors[0].code, "unterminated_quoted_field");
});
test("enforces bounded input size", () => {
  const result = importInvoiceCsv("x".repeat(2_000_001));
  assert.equal(result.errors[0].code, "file_too_large");
});
test("rejects excessive row counts", () => {
  const result = importInvoiceCsv(header + Array.from({length: 5001}, () => '\nA,1,2026-12-01,INR,100,18,118').join(""));
  assert.equal(result.errors[0].code, "row_limit_exceeded");
});
test("reports row-level discrepancies without dropping the source row", () => {
  const result = importInvoiceCsv(header + '\nVendor A,INV-1,2026-12-01,INR,100,18,999');
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].status, "high");
  assert.ok(result.rows[0].flags.some(flag => flag.code === "total_math_mismatch"));
  assert.equal(result.summary.high, 1);
});
test("empty input is rejected with a stable error code", () => {
  assert.equal(importInvoiceCsv(" ").errors[0].code, "empty_file");
});
