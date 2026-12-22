import test from "node:test";
import assert from "node:assert/strict";
import { evaluateB2CDiscoveryEligibility } from "./discovery-b2c-eligibility-policy.js";

test("digital marketing agencies are excluded from B2C public-post discovery", () => {
  for (const business of [
    { business_type: "Digital Marketing", niche: "SEO and social media" },
    { business_type: "Agency", niche: "Local services", services: ["Google Ads", "Digital marketing"] },
  ]) {
    assert.deepEqual(evaluateB2CDiscoveryEligibility({ business }), {
      eligible: false,
      reason: "b2b_service_category",
      category: "digital_marketing_agency",
    });
  }
});

test("wholesale, manufacturing and industrial procurement profiles are excluded", () => {
  for (const category of ["Wholesale supplier", "Industrial Manufacturing", "Raw material distributor", "B2B procurement"]) {
    assert.deepEqual(evaluateB2CDiscoveryEligibility({ category }), {
      eligible: false, reason: "b2b_service_category", category: "digital_marketing_agency",
    });
  }
});

test("consumer categories remain eligible for B2C discovery", () => {
  for (const category of ["Construction services", "Footwear shop", "RO water purifier repair", "Home interior design"]) {
    assert.equal(evaluateB2CDiscoveryEligibility({ category }).eligible, true);
  }
});

test("empty and unknown categories fail open without inventing exclusions", () => {
  assert.equal(evaluateB2CDiscoveryEligibility({}).eligible, true);
  assert.equal(evaluateB2CDiscoveryEligibility({ category: "Retail shop" }).eligible, true);
});
