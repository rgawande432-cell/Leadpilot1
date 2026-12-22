const test = require("node:test");
const assert = require("node:assert/strict");
const policy = require("../../leadpilot/construction-supplier-policy.js");

test("construction supplier tags persist only the selected material categories", () => {
  const services = policy.buildConstructionSupplierServices(
    ["Cement retail", "construction_material:old", "service_area:Old area"],
    ["cement", "tmt steel", "unknown"],
    ["Baner, Pune", "Wakad, Pune"]
  );
  assert.deepEqual(policy.parseConstructionSupplierTags(services), {
    materials: ["cement", "tmt steel"],
    serviceAreas: ["Baner, Pune", "Wakad, Pune"]
  });
  assert.ok(services.includes("Cement retail"));
  assert.equal(services.some(x => x === "construction_material:old"), false);
});

test("supplier service area tags are normalized and blank areas are ignored", () => {
  const services = policy.buildConstructionSupplierServices([], ["sand"], ["  Kharadi   Pune ", " ", "x"]);
  assert.deepEqual(policy.parseConstructionSupplierTags(services), {
    materials: ["sand"],
    serviceAreas: ["Kharadi Pune"]
  });
});
