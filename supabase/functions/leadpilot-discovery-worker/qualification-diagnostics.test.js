import { qualificationRejectionReasons } from "./qualification-diagnostics.js";

const base = {
  heuristic: { buyerRole: "customer_or_buyer", hasDirectIntent: true, intent: "explicit", matched: ["builder"], fresh: false, areaMatch: true },
  score: 0,
};

Deno.test("qualification diagnostics distinguish missing, invalid, future, and stale publication dates", () => {
  const cases = [
    [{}, "missing_publication_date"],
    [{ published_at: "unknown-date" }, "invalid_publication_date"],
    [{ published_at: new Date(Date.now() + 86400000).toISOString() }, "future_publication_date"],
    [{ published_at: new Date(Date.now() - 40 * 86400000).toISOString() }, "stale_publication_date"],
  ];
  for (const [item, expected] of cases) {
    const reasons = qualificationRejectionReasons({ ...base, item });
    if (!reasons.includes(expected)) throw new Error("Missing date reason " + expected + ": " + reasons.join(","));
  }
});

Deno.test("qualification diagnostics preserve explicit buyer and location rejection reasons", () => {
  const reasons = qualificationRejectionReasons({
    item: { published_at: new Date().toISOString() },
    heuristic: { buyerRole: "unknown", hasDirectIntent: false, intent: "research", matched: [], fresh: false, areaMatch: false },
    score: 0,
  });
  for (const expected of ["not_identified_as_customer", "no_direct_buyer_intent_evidence", "no_explicit_buyer_intent", "no_business_term_match", "target_area_not_matched"]) {
    if (!reasons.includes(expected)) throw new Error("Missing qualification reason " + expected);
  }
});
