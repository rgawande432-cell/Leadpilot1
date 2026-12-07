/**
 * UrbanLeads Enterprise Finance Intelligence — deterministic validation core.
 * No network calls, AI claims, payment execution, or persistence.
 * Inputs are extracted/reviewed fields; OCR and secure document intake are separate stages.
 */
const text = (v) => String(v ?? "").trim();
const cents = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(String(v).replace(/[,₹$€£\s]/g, ""));
  if (!Number.isFinite(n)) return null;
  return Math.round((n + Number.EPSILON) * 100);
};
const isoDate = (v) => {
  const s = text(v);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(s + "T00:00:00.000Z");
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10) === s ? s : null;
};
const normKey = (v) => text(v).toLocaleLowerCase("en").replace(/[^a-z0-9]/g,"");
export function normalizeInvoice(input = {}) {
  const lines = Array.isArray(input.line_items) ? input.line_items.map((line) => {
    const quantity = Number(line?.quantity);
    const unitPriceCents = cents(line?.unit_price);
    const amountCents = cents(line?.amount);
    return {
      description: text(line?.description).slice(0,300),
      quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : null,
      unitPriceCents,
      amountCents
    };
  }) : [];
  const subtotalCents = cents(input.subtotal);
  const taxCents = cents(input.tax_amount ?? input.tax);
  const shippingCents = cents(input.shipping_amount ?? 0);
  const discountCents = cents(input.discount_amount ?? 0);
  const totalCents = cents(input.total_amount ?? input.total);
  return {
    vendorName: text(input.vendor_name).slice(0,200),
    invoiceNumber: text(input.invoice_number).slice(0,120),
    issueDate: isoDate(input.issue_date),
    dueDate: input.due_date ? isoDate(input.due_date) : null,
    currency: text(input.currency || "INR").toUpperCase().slice(0,3),
    subtotalCents, taxCents, shippingCents, discountCents, totalCents,
    purchaseOrderNumber: text(input.purchase_order_number).slice(0,120),
    lineItems: lines
  };
}
export function invoiceFingerprint(invoice) {
  const i = normalizeInvoice(invoice);
  return [normKey(i.vendorName),normKey(i.invoiceNumber),i.currency,i.totalCents ?? "unknown"].join("|");
}
export function analyseInvoice(input, existingInvoices = [], purchaseOrder = null) {
  const invoice = normalizeInvoice(input);
  const flags = [];
  const add = (code, severity, evidence) => flags.push({code,severity,evidence});
  if (!invoice.vendorName) add("vendor_missing","review","Vendor name is missing.");
  if (!invoice.invoiceNumber) add("invoice_number_missing","review","Invoice number is missing.");
  if (!invoice.issueDate) add("issue_date_invalid","high","Issue date is missing or is not a valid YYYY-MM-DD date.");
  if (!invoice.currency || invoice.currency.length !== 3) add("currency_invalid","high","Currency must be a three-letter code.");
  if (invoice.totalCents === null || invoice.totalCents < 0) add("total_invalid","high","Invoice total is missing, invalid or negative.");
  if (invoice.dueDate && invoice.issueDate && invoice.dueDate < invoice.issueDate) add("due_before_issue","high","Due date is earlier than invoice issue date.");
  if (invoice.subtotalCents !== null && invoice.taxCents !== null && invoice.totalCents !== null) {
    const expected = invoice.subtotalCents + invoice.taxCents + (invoice.shippingCents || 0) - (invoice.discountCents || 0);
    if (Math.abs(expected - invoice.totalCents) > 1) add("total_math_mismatch","high",`Expected ${expected} cents from subtotal/tax/shipping/discount; observed ${invoice.totalCents} cents.`);
  }
  if (invoice.lineItems.some(x => x.quantity === null || x.unitPriceCents === null || x.amountCents === null)) add("line_item_incomplete","review","At least one line item has a missing or invalid quantity/price/amount.");
  const key = invoiceFingerprint(invoice);
  const duplicates = existingInvoices.filter(row => {
    const old = normalizeInvoice(row);
    return invoice.invoiceNumber && normKey(old.vendorName) === normKey(invoice.vendorName) &&
      normKey(old.invoiceNumber) === normKey(invoice.invoiceNumber);
  });
  if (duplicates.length) add("possible_duplicate_invoice","high",`Same normalized vendor and invoice number already exists in ${duplicates.length} saved record(s).`);
  if (purchaseOrder) {
    const poTotal = cents(purchaseOrder.total_amount ?? purchaseOrder.total);
    const poCurrency = text(purchaseOrder.currency || "INR").toUpperCase();
    if (poCurrency !== invoice.currency) add("po_currency_mismatch","high",`Invoice currency ${invoice.currency} differs from PO currency ${poCurrency}.`);
    if (poTotal !== null && invoice.totalCents !== null && Math.abs(poTotal - invoice.totalCents) > 1) {
      add("po_amount_mismatch","review",`PO total ${poTotal} cents differs from invoice total ${invoice.totalCents} cents.`);
    }
    const poNumber = text(purchaseOrder.purchase_order_number ?? purchaseOrder.number);
    if (poNumber && invoice.purchaseOrderNumber && normKey(poNumber) !== normKey(invoice.purchaseOrderNumber)) {
      add("po_reference_mismatch","high","Invoice PO reference does not match the supplied purchase order.");
    }
  }
  const severity = flags.some(x=>x.severity==="high") ? "high" : flags.length ? "review" : "clear";
  return {
    invoice, fingerprint:key, status:severity, flags,
    decision:"human_review_required",
    paymentAction:"none",
    disclaimer:"Rule-based checks only. A clear result is not proof of authenticity, delivery, approval or payment authorization."
  };
}
