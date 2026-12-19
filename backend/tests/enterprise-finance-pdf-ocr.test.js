import test from "node:test";
import assert from "node:assert/strict";
import { validateInvoicePdfUpload } from "../../leadpilot/enterprise/finance-pdf-upload.js";
import { adaptInvoicePdfText } from "../../leadpilot/enterprise/finance-pdf-text-adapter.js";
import { reviewInvoiceOcrResult } from "../../leadpilot/enterprise/finance-ocr-review.js";

const pdf = (body = "%PDF-1.7\n1 0 obj << /Type /Page >> endobj\n%%EOF") => new TextEncoder().encode(body);
const meta = { filename: "invoice.pdf", contentType: "application/pdf" };

test("accepts a basic PDF for downstream extraction without parsing it", () => {
  const result = validateInvoicePdfUpload(pdf(), meta);
  assert.equal(result.status, "accepted_for_text_extraction");
  assert.equal(result.metadata.parserInvoked, false);
});
test("rejects invalid bytes, extension, MIME, size and missing EOF", () => {
  assert.equal(validateInvoicePdfUpload(null, meta).errors[0].code, "file_bytes_invalid");
  assert.equal(validateInvoicePdfUpload(pdf(), { ...meta, filename: "invoice.doc" }).errors[0].code, "pdf_filename_invalid");
  assert.equal(validateInvoicePdfUpload(pdf(), { ...meta, contentType: "text/html" }).errors[0].code, "pdf_mime_type_invalid");
  assert.equal(validateInvoicePdfUpload(new Uint8Array(15 * 1024 * 1024 + 1), meta).errors[0].code, "file_size_limit_exceeded");
  assert.equal(validateInvoicePdfUpload(pdf("%PDF-1.7\n/Type /Page"), meta).errors[0].code, "pdf_eof_missing");
});
test("rejects encrypted and active-content PDFs", () => {
  assert.equal(validateInvoicePdfUpload(pdf("%PDF-1.7 /Encrypt <<>> /Type /Page %%EOF"), meta).errors[0].code, "encrypted_pdf_unsupported");
  assert.equal(validateInvoicePdfUpload(pdf("%PDF-1.7 /JavaScript (alert) /Type /Page %%EOF"), meta).errors[0].code, "pdf_javascript_rejected");
  assert.equal(validateInvoicePdfUpload(pdf("%PDF-1.7 /Launch /Type /Page %%EOF"), meta).errors[0].code, "pdf_launch_action_rejected");
  assert.equal(validateInvoicePdfUpload(pdf("%PDF-1.7 /EmbeddedFile /Type /Page %%EOF"), meta).errors[0].code, "pdf_embedded_file_rejected");
});
test("text adapter extracts candidate fields from vetted parser output", () => {
  const result = adaptInvoicePdfText({ pages: ["Vendor: Acme Supplies\nInvoice No: INV-100\nInvoice Date: 2026-12-01\nCurrency: INR\nSubtotal: 100.00\nTax: 18.00\nGrand Total: 118.00"] });
  assert.equal(result.status, "review_required");
  assert.equal(result.invoice.vendorName, "Acme Supplies");
  assert.equal(result.invoice.invoiceNumber, "INV-100");
  assert.equal(result.invoice.totalCents, 11800);
  assert.equal(result.nextStage, "human_review");
});
test("routes scanned or image-only PDF output to OCR without inventing fields", () => {
  const result = adaptInvoicePdfText({ pages: [""] });
  assert.equal(result.status, "ocr_required");
  assert.equal(result.invoice, null);
  assert.equal(result.nextStage, "ocr");
});
test("text adapter enforces page and text limits", () => {
  assert.equal(adaptInvoicePdfText({ pages: Array(101).fill("x") }).errors[0].code, "pdf_page_limit_exceeded");
  assert.equal(adaptInvoicePdfText({ pages: ["x".repeat(100001)] }).errors[0].code, "pdf_page_text_limit_exceeded");
  assert.equal(adaptInvoicePdfText(null).errors[0].code, "parsed_pdf_pages_required");
});
test("OCR review accepts high-confidence candidates and flags low confidence", () => {
  const result = reviewInvoiceOcrResult({ pageCount: 1, fields: [{ name: "invoice_number", value: "A-1", confidence: 0.98 }, { name: "total_amount", value: "118", confidence: 0.4 }] });
  assert.equal(result.status, "review_required");
  assert.equal(result.summary.accepted, 1);
  assert.equal(result.fields[1].status, "manual_review");
  assert.equal(result.paymentAction, "none");
});
test("OCR gate rejects malformed confidence, page counts and oversized results", () => {
  assert.equal(reviewInvoiceOcrResult({ pageCount: 1, fields: [{ name: "x", value: "y", confidence: 2 }] }).fields[0].status, "manual_review");
  assert.equal(reviewInvoiceOcrResult({ pageCount: 0, fields: [] }).errors[0].code, "ocr_page_count_invalid");
  assert.equal(reviewInvoiceOcrResult({ pageCount: 1, fields: Array(81).fill({}) }).errors[0].code, "ocr_field_limit_exceeded");
});
