import test from "node:test";
import assert from "node:assert/strict";
import { parseCsvRows, prepareCatalogueImport, buildShopOnboardingLocation, buildLocationTransferDraft } from "../../ai-dukaan/onboarding-catalogue.js";

test("CSV parser handles quoted commas, escaped quotes, CRLF and Unicode", () => {
  const parsed = parseCsvRows('name,base_unit,description\r\n"Rice, premium",kg,"Grade ""A"", Indian"\r\nचावल,kg,local');
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.rows[1], ["Rice, premium", "kg", 'Grade "A", Indian']);
  assert.equal(parsed.rows[2][0], "चावल");
});

test("catalogue import validates required columns and price/quantity precision", () => {
  assert.match(prepareCatalogueImport("name,sku\nRice,R1").error, /base_unit/);
  const result = prepareCatalogueImport("name,base_unit,selling_price,cost_price,reorder_level\nRice,kg,1.999,2,3.1234");
  assert.equal(result.validRows.length, 0);
  assert.equal(result.invalidRows.length, 1);
});

test("catalogue import detects duplicate SKUs across file and existing tenant catalogue", () => {
  const result = prepareCatalogueImport(
    "name,sku,base_unit\nRice,R-1,kg\nRice bag,r-1,bag\nWheat,W-1,kg\nWheat,W-1,kg",
    { existingProducts: [{ name: "Salt", sku: "S-1", base_unit: "kg" }] }
  );
  assert.equal(result.validRows.length, 2);
  assert.deepEqual(result.validRows.map(row => row.sku), ["R-1", "W-1"]);
  assert.equal(result.duplicateRows.length, 2);
});

test("catalogue import detects existing name+unit duplicate without SKU and caps file size and rows", () => {
  const result = prepareCatalogueImport("name,sku,base_unit\nRice,,kg\nRice,,kg", {
    existingProducts: [{ name: " rice ", sku: null, base_unit: "KG" }]
  });
  assert.equal(result.validRows.length, 0);
  assert.equal(result.duplicateRows.length, 0);
  assert.equal(result.invalidRows.length, 2);
  assert.match(result.invalidRows[0].errors.join(" "), /unique SKU/);
  assert.match(parseCsvRows("x".repeat(1_000_001)).error, /1 MB/);
  const rows = "name,base_unit\n" + Array.from({length: 501}, (_, i) => "P" + i + ",kg").join("\n");
  assert.match(prepareCatalogueImport(rows).error, /limited to 500/);
});

test("unclosed CSV quote fails closed", () => {
  assert.match(parseCsvRows('name,base_unit\n"Rice,kg').error, /unclosed/);
});

test("shop onboarding location requires valid type and owner approval", () => {
  assert.equal(buildShopOnboardingLocation({name:" "}).ok, false);
  const result = buildShopOnboardingLocation({name:"Warehouse 2",locationType:"warehouse"});
  assert.equal(result.ok, true);
  assert.equal(result.requiresOwnerApproval, true);
  assert.deepEqual(result.location, {name:"Warehouse 2",location_type:"warehouse",is_active:true});
});

test("multi-location transfer draft validates stock and cannot post without atomic RPC", () => {
  const product={id:"p1",name:"Cement",base_unit:"bag"};
  const source={id:"l1",name:"Shop"},destination={id:"l2",name:"Warehouse"};
  assert.equal(buildLocationTransferDraft({product,fromLocation:source,toLocation:source,quantity:2,sourceQuantity:5}).ok,false);
  assert.equal(buildLocationTransferDraft({product,fromLocation:source,toLocation:destination,quantity:6,sourceQuantity:5}).ok,false);
  const result=buildLocationTransferDraft({product,fromLocation:source,toLocation:destination,quantity:"2.5",sourceQuantity:"5"});
  assert.equal(result.ok,true);
  assert.equal(result.safeToPost,false);
  assert.equal(result.status,"awaiting_owner_review");
  assert.equal(result.draft.quantity,2.5);
});
