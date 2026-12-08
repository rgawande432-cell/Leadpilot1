import test from "node:test";
import assert from "node:assert/strict";
import { buildExpenseAnalytics } from "../../leadpilot/enterprise/finance-expense-analytics.js";

test("separates actual paid spend from approved commitments", () => {
  const result = buildExpenseAnalytics([
    { vendorName: "Vendor A", total_amount: "1200.00", currency: "INR", paymentStatus: "paid", paidAt: "2026-11-04" },
    { vendorName: "Vendor A", total_amount: "800.00", currency: "INR", paymentStatus: "approved", issueDate: "2026-11-05" },
    { vendorName: "Vendor B", total_amount: "500.00", currency: "USD", paymentStatus: "settled", paidAt: "2026-12-02" }
  ]);
  assert.equal(result.ok, true);
  const inr = result.currencies.find(x => x.currency === "INR");
  assert.equal(inr.paidSpendCents, 120000);
  assert.equal(inr.approvedCommitmentCents, 80000);
  assert.equal(inr.topVendorSharePercent, 100);
  assert.equal(result.currencies.find(x => x.currency === "USD").paidSpendCents, 50000);
});
test("groups paid spend by month and vendor without mixing currencies", () => {
  const result = buildExpenseAnalytics([
    { vendorName: "A", total_amount: "100", currency: "INR", paymentStatus: "paid", paidAt: "2026-01-20" },
    { vendorName: "B", total_amount: "50", currency: "INR", paymentStatus: "paid", paidAt: "2026-02-20" },
    { vendorName: "C", total_amount: "90", currency: "EUR", paymentStatus: "paid", paidAt: "2026-02-20" }
  ]);
  const inr = result.currencies.find(x => x.currency === "INR");
  assert.deepEqual(inr.monthlyPaidSpend.map(x => x.month), ["2026-01", "2026-02"]);
  assert.equal(inr.topVendors[0].vendorName, "A");
  assert.equal(result.currencies.length, 2);
});
test("excludes draft/rejected records and counts malformed amounts", () => {
  const result = buildExpenseAnalytics([
    { total_amount: "12", paymentStatus: "draft" },
    { total_amount: "bad", paymentStatus: "paid" },
    { total_amount: "20", paymentStatus: "paid", currency: "not-currency" }
  ]);
  assert.equal(result.ignored.excludedStatus, 1);
  assert.equal(result.ignored.invalidAmount, 2);
  assert.equal(result.currencies.length, 0);
});
test("bounds record volume and validates input", () => {
  assert.equal(buildExpenseAnalytics({}).error, "records_must_be_array");
  assert.equal(buildExpenseAnalytics([{ paymentStatus: "paid" }, { paymentStatus: "paid" }], { maxRecords: 1 }).error, "record_limit_exceeded");
});
test("reports methodology and does not forecast or perform FX conversion", () => {
  const result = buildExpenseAnalytics([{ total_amount: "10", paymentStatus: "paid", currency: "INR", paidAt: "bad" }]);
  assert.equal(result.methodology.forecasting, "Not performed");
  assert.equal(result.ignored.invalidDate, 1);
  assert.equal(result.currencies[0].monthlyPaidSpend.length, 0);
});
