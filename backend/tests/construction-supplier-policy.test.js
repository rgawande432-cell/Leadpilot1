import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../../leadpilot/construction-supplier-policy.js", import.meta.url), "utf8");
const sandbox = { globalThis: {} };
vm.runInNewContext(source, sandbox);
const policy = sandbox.globalThis.ConstructionSupplierPolicy;

test("construction supplier tags persist selected materials and service areas", () => {
  const services = policy.buildConstructionSupplierServices(
    ["Cement retail", "construction_material:old", "service_area:Old area"],
    ["cement", "tmt steel", "unknown"],
    ["Baner, Pune", "Wakad, Pune"]
  );
  const parsed = policy.parseConstructionSupplierTags(services);
  assert.deepEqual(Array.from(parsed.materials), ["cement", "tmt steel"]);
  assert.deepEqual(Array.from(parsed.serviceAreas), ["Baner, Pune", "Wakad, Pune"]);
  assert.ok(services.includes("Cement retail"));
  assert.equal(services.some(x => x === "construction_material:old"), false);
});

test("supplier service area tags are normalized and blank areas are ignored", () => {
  const services = policy.buildConstructionSupplierServices([], ["sand"], ["  Kharadi   Pune ", " "]);
  const parsed = policy.parseConstructionSupplierTags(services);
  assert.deepEqual(Array.from(parsed.materials), ["sand"]);
  assert.deepEqual(Array.from(parsed.serviceAreas), ["Kharadi Pune"]);
});

test("requires stocked material opt-in for building-material suppliers", () => {
  const result = policy.validateConstructionSupplierOptIn({
    businessType: "Retail shop",
    niche: "Building materials supplier",
    services: ["cement retail"],
    materials: [],
    buyerRequestsEnabled: true,
    publicListingEnabled: true
  });
  assert.equal(result.valid, false);
  assert.match(result.reason, /actually stock or supply/i);
});

test("allows a construction supplier to opt in with a declared stocked material", () => {
  const result = policy.validateConstructionSupplierOptIn({
    businessType: "Retail shop",
    niche: "Building materials supplier",
    services: ["cement retail"],
    materials: ["cement"],
    buyerRequestsEnabled: true,
    publicListingEnabled: true
  });
  assert.equal(result.valid, true);
});
