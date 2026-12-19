/**
 * UrbanLeads Finance — adapter for output from a vetted PDF text parser or OCR engine.
 * Does not read PDF bytes, call OCR, or claim that extracted values are verified.
 */
import { analyseInvoice } from "./finance-intelligence.js";

const MAX_PAGES = 100;
const MAX_PAGE_CHARS = 100000;
const MAX_TOTAL_CHARS = 2_000_000;
const clean = value => String(value ?? "").replace(/\u0000/g, "").trim();
const fail = code => ({ status: "invalid", pages: [], text: "", invoice: null, errors: [{ code }] });

function findValue(source, patterns) {
  for (const pattern of patterns) {
    const match = source.match(pattern);
    if (match?.[1]) return match[1].trim();
  }
  return "";
}
export function adaptInvoicePdfText(parsed, options = {}) {
  if (!parsed || !Array.isArray(parsed.pages)) return fail("parsed_pdf_pages_required");
  if (!parsed.pages.length) return fail("pdf_has_no_pages");
  if (parsed.pages.length > MAX_PAGES) return fail("pdf_page_limit_exceeded");
  const pages = [];
  let total = 0;
  for (const page of parsed.pages) {
    const content = clean(typeof page === "string" ? page : page?.text);
    if (content.length > MAX_PAGE_CHARS) return fail("pdf_page_text_limit_exceeded");
    total += content.length;
    if (total > MAX_TOTAL_CHARS) return fail("pdf_text_limit_exceeded");
    pages.push(content);
  }
  const combined = pages.join("\n");
  const hasText = combined.replace(/\s/g, "").length > 40;
  if (!hasText) return {
    status: "ocr_required",
    pages: pages.map((text, index) => ({ pageNumber: index + 1, characterCount: text.length })),
    text: "",
    invoice: null,
    analysis: null,
    errors: [],
    nextStage: "ocr",
    disclaimer: "No usable embedded text was returned by the PDF parser. OCR is required; no values were invented."
  };
  const invoice = {
    vendor_name: findValue(combined, [/^(?:vendor|supplier|seller|from)\s*[:#-]\s*(.{2,120})$/im]),
    invoice_number: findValue(combined, [/^(?:invoice\s*(?:no|number|#)|bill\s*(?:no|number))\s*[:#-]\s*([A-Z0-9/-]{2,80})$/im]),
    issue_date: findValue(combined, [/^(?:invoice\s*date|issue\s*date|date)\s*[:#-]\s*(\d{4}-\d{2}-\d{2})$/im]),
    due_date: findValue(combined, [/^(?:due\s*date|payment\s*due)\s*[:#-]\s*(\d{4}-\d{2}-\d{2})$/im]),
    currency: findValue(combined, [/^(?:currency)\s*[:#-]\s*([A-Z]{3})$/im]) || (/[₹]/.test(combined) ? "INR" : ""),
    subtotal: findValue(combined, [/^(?:sub\s*total|subtotal|taxable\s*amount)\s*[:#-]?\s*[₹$]?\s*([\d,]+(?:\.\d{1,2})?)$/im]),
    tax_amount: findValue(combined, [/^(?:tax|gst|tax\s*amount)\s*[:#-]?\s*[₹$]?\s*([\d,]+(?:\.\d{1,2})?)$/im]),
    total_amount: findValue(combined, [/^(?:grand\s*total|invoice\s*total|total\s*amount|total)\s*[:#-]?\s*[₹$]?\s*([\d,]+(?:\.\d{1,2})?)$/im])
  };
  const analysis = analyseInvoice(invoice, options.existingInvoices || []);
  const missing = ["vendor_name", "invoice_number", "issue_date", "total_amount"].filter(key => !invoice[key]);
  return {
    status: "review_required",
    pages: pages.map((text, index) => ({ pageNumber: index + 1, characterCount: text.length })),
    text: combined,
    invoice: analysis.invoice,
    analysis,
    missingFields: missing,
    errors: [],
    nextStage: "human_review",
    disclaimer: "Text-derived fields are untrusted suggestions. Confirm every value against the original PDF before saving or approving. No record or payment action was created."
  };
}
