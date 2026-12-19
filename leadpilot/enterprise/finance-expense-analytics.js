/**
 * UrbanLeads Enterprise Finance — evidence-based expense analytics.
 * Amounts remain separated by currency. Only paid records count as actual spend;
 * approved/unpaid records are reported as commitments, never mixed into spend.
 * No forecasting, FX conversion, or invented categorization.
 */
const clean = (v, max = 160) => String(v ?? "").trim().slice(0, max);
const amountCents = value => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(String(value).replace(/[,₹$€£\s]/g, ""));
  return Number.isFinite(n) && n >= 0 ? Math.round((n + Number.EPSILON) * 100) : null;
};
const validMonth = value => {
  const match = /^(\d{4})-(\d{2})/.exec(String(value ?? ""));
  if (!match) return null;
  const month = Number(match[2]);
  return month >= 1 && month <= 12 ? match[1] + "-" + match[2] : null;
};
export function buildExpenseAnalytics(records = [], options = {}) {
  if (!Array.isArray(records)) return { ok: false, error: "records_must_be_array" };
  const max = Math.min(10000, Math.max(1, Number.isInteger(options.maxRecords) ? options.maxRecords : 5000));
  if (records.length > max) return { ok: false, error: "record_limit_exceeded" };
  const currencies = new Map();
  const ignored = { invalidAmount: 0, invalidDate: 0, excludedStatus: 0 };
  const ensure = currency => {
    if (!currencies.has(currency)) currencies.set(currency, { currency, paidSpendCents: 0, approvedCommitmentCents: 0, paidInvoiceCount: 0, commitmentCount: 0, vendorTotals: new Map(), monthlyPaidSpendCents: new Map() });
    return currencies.get(currency);
  };
  for (const row of records) {
    const status = clean(row?.paymentStatus || row?.status, 40).toLowerCase();
    const paid = ["paid", "settled"].includes(status);
    const commitment = ["approved", "scheduled", "payment_pending"].includes(status);
    if (!paid && !commitment) { ignored.excludedStatus++; continue; }
    const cents = amountCents(row?.totalCents !== undefined ? Number(row.totalCents) / 100 : row?.total_amount ?? row?.total);
    if (cents === null) { ignored.invalidAmount++; continue; }
    const currency = clean(row?.currency || "INR", 3).toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) { ignored.invalidAmount++; continue; }
    const vendor = clean(row?.vendorName || row?.vendor_name || "Unspecified vendor", 200) || "Unspecified vendor";
    const bucket = ensure(currency);
    if (paid) {
      bucket.paidSpendCents += cents;
      bucket.paidInvoiceCount++;
      const month = validMonth(row?.paidAt || row?.paid_at || row?.issueDate || row?.issue_date);
      if (!month) ignored.invalidDate++;
      else bucket.monthlyPaidSpendCents.set(month, (bucket.monthlyPaidSpendCents.get(month) || 0) + cents);
      bucket.vendorTotals.set(vendor, (bucket.vendorTotals.get(vendor) || 0) + cents);
    } else {
      bucket.approvedCommitmentCents += cents;
      bucket.commitmentCount++;
    }
  }
  const summaries = [...currencies.values()].map(bucket => {
    const vendors = [...bucket.vendorTotals.entries()].map(([vendorName, spendCents]) => ({ vendorName, spendCents })).sort((a,b) => b.spendCents-a.spendCents || a.vendorName.localeCompare(b.vendorName));
    const topVendor = vendors[0];
    return {
      currency: bucket.currency,
      paidSpendCents: bucket.paidSpendCents,
      approvedCommitmentCents: bucket.approvedCommitmentCents,
      paidInvoiceCount: bucket.paidInvoiceCount,
      commitmentCount: bucket.commitmentCount,
      topVendors: vendors.slice(0, 5),
      topVendorSharePercent: bucket.paidSpendCents > 0 && topVendor ? Math.round(topVendor.spendCents / bucket.paidSpendCents * 10000) / 100 : null,
      monthlyPaidSpend: [...bucket.monthlyPaidSpendCents.entries()].sort(([a],[b]) => a.localeCompare(b)).map(([month, spendCents]) => ({ month, spendCents }))
    };
  }).sort((a,b) => a.currency.localeCompare(b.currency));
  return {
    ok: true,
    recordCount: records.length,
    includedCurrencyCount: summaries.length,
    currencies: summaries,
    ignored,
    methodology: {
      actualSpend: "Only paid/settled invoices",
      commitments: "Approved/scheduled/payment-pending invoices, shown separately",
      currency: "No currency conversion; currencies are never combined",
      vendorRanking: "Paid invoice totals only",
      forecasting: "Not performed"
    }
  };
}
