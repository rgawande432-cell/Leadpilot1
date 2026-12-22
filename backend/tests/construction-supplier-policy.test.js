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


test("complete supplier onboarding round-trip preserves materials, service areas and both opt-ins", () => {
  const submitted = {
    existingServices: ["Cement retail", "Bulk delivery"],
    materials: ["cement", "aggregate"],
    serviceAreas: ["Baner, Pune", "  Wakad   Pune "],
    publicListingEnabled: true,
    buyerRequestsEnabled: true
  };
  const persistedServices = policy.buildConstructionSupplierServices(
    submitted.existingServices,
    submitted.materials,
    submitted.serviceAreas
  );
  const reloaded = policy.parseConstructionSupplierTags(persistedServices);
  const eligibility = policy.validateConstructionSupplierOptIn({
    businessType: "Building materials",
    niche: "Construction materials supplier",
    services: persistedServices,
    materials: reloaded.materials,
    buyerRequestsEnabled: submitted.buyerRequestsEnabled,
    publicListingEnabled: submitted.publicListingEnabled
  });

  assert.equal(eligibility.valid, true);
  assert.deepEqual(Array.from(reloaded.materials), ["cement", "aggregate"]);
  assert.deepEqual(Array.from(reloaded.serviceAreas), ["Baner, Pune", "Wakad Pune"]);
  assert.ok(persistedServices.includes("Cement retail"));
  assert.ok(persistedServices.includes("construction_material:cement"));
  assert.ok(persistedServices.includes("construction_material:aggregate"));
  assert.ok(persistedServices.includes("service_area:Baner, Pune"));
  assert.ok(persistedServices.includes("service_area:Wakad Pune"));
});

test("blocks buyer-request opt-in when public listing is disabled", () => {
  const result = policy.validateConstructionSupplierOptIn({
    businessType: "Building materials",
    niche: "Cement supplier",
    services: ["cement retail"],
    materials: ["cement"],
    buyerRequestsEnabled: true,
    publicListingEnabled: false
  });
  assert.equal(result.valid, false);
  assert.match(result.reason, /public business profile/i);
});

test("does not require construction material selection when supplier has not opted in", () => {
  const result = policy.validateConstructionSupplierOptIn({
    businessType: "Building materials",
    niche: "Cement supplier",
    services: ["cement retail"],
    materials: [],
    buyerRequestsEnabled: false,
    publicListingEnabled: false
  });
  assert.equal(result.valid, true);
});

test("rejects unsupported material labels instead of persisting a false construction tag", () => {
  const services = policy.buildConstructionSupplierServices([], ["cement", "ready-mix concrete", "unknown"], []);
  const parsed = policy.parseConstructionSupplierTags(services);
  assert.deepEqual(Array.from(parsed.materials), ["cement"]);
  assert.equal(services.some(tag => tag.includes("ready-mix concrete")), false);
});
