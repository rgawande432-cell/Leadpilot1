import test from "node:test";
import assert from "node:assert/strict";
import { buildShopTwinSnapshot } from "../../ai-dukaan/shop-twin.js";

const products = [
  { id: "p1", name: "Rice", sku: "R-1", base_unit: "kg", cost_price: 40, reorder_level: 5 },
  { id: "p2", name: "Soap", sku: null, base_unit: "piece", cost_price: 12, reorder_level: 2 }
];
const locations = [{ id: "l1", name: "Main Shop" }, { id: "l2", name: "Warehouse" }];

test("digital twin aggregates catalogue, suppliers, stock and low-stock without mixing units", () => {
  const snapshot = buildShopTwinSnapshot({
    products, locations, suppliers: [{ id: "s1" }],
    balances: [
      { product_id: "p1", location_id: "l1", quantity: 3 },
      { product_id: "p2", location_id: "l2", quantity: 9 },
      { product_id: "p1", location_id: "l2", quantity: 0 }
    ]
  });
  assert.equal(snapshot.productCount, 2);
  assert.equal(snapshot.supplierCount, 1);
  assert.equal(snapshot.locationCount, 2);
  assert.equal(snapshot.stockedLines, 2);
  assert.equal(snapshot.lowStockLines, 2);
  assert.equal(snapshot.estimatedInventoryCost, 228);
  assert.equal(snapshot.inventory.length, 3);
  assert.equal(snapshot.inventory[0].productName, "Rice");
});

test("ledger view maps labels and retains signed stock deltas", () => {
  const snapshot = buildShopTwinSnapshot({
    products, locations,
    movements: [
      { product_id: "p1", location_id: "l1", movement_type: "purchase", quantity_delta: 10, unit: "kg" },
      { product_id: "p2", location_id: "l2", movement_type: "sale", quantity_delta: -2, unit: "piece" }
    ]
  });
  assert.equal(snapshot.recentMovements[0].productName, "Rice");
  assert.equal(snapshot.recentMovements[0].delta, 10);
  assert.equal(snapshot.recentMovements[1].delta, -2);
  assert.equal(snapshot.recentMovements[1].locationName, "Warehouse");
});

test("missing or malformed quantities fail closed to zero and unknown relations are labelled", () => {
  const snapshot = buildShopTwinSnapshot({
    balances: [{ product_id: "missing", location_id: "missing", quantity: "not-a-number" }],
    movements: [{ product_id: "missing", location_id: "missing", quantity_delta: "NaN" }]
  });
  assert.equal(snapshot.inventory[0].quantity, 0);
  assert.equal(snapshot.inventory[0].estimatedCostValue, 0);
  assert.equal(snapshot.inventory[0].productName, "Unknown product");
  assert.equal(snapshot.recentMovements[0].delta, 0);
});

test("movement history is capped at the newest fifteen rows", () => {
  const movements = Array.from({ length: 20 }, (_, i) => ({
    product_id: "p1", location_id: "l1", movement_type: "sale", quantity_delta: -1, created_at: String(i)
  }));
  const snapshot = buildShopTwinSnapshot({ products, locations, movements });
  assert.equal(snapshot.recentMovements.length, 15);
});

test("analytics never turns corrupt negative balances or costs into negative inventory value",()=>{
 const snapshot=buildShopTwinSnapshot({products:[{id:"p",name:"Rice",cost_price:-12,reorder_level:5}],locations:[{id:"l",name:"Shop"}],
  balances:[{product_id:"p",location_id:"l",quantity:-4}]});
 assert.equal(snapshot.inventory[0].quantity,0);
 assert.equal(snapshot.inventory[0].estimatedCostValue,0);
 assert.equal(snapshot.lowStockLines,1);
 assert.equal(snapshot.estimatedInventoryCost,0);
});
test("recent movement analytics sorts timestamps before applying the fifteen-row window",()=>{
 const movements=Array.from({length:20},(_,i)=>({product_id:"p1",location_id:"l1",movement_type:"sale",quantity_delta:-1,created_at:new Date(2026,0,i+1).toISOString()}));
 const snapshot=buildShopTwinSnapshot({products,locations,movements});
 assert.equal(snapshot.recentMovements.length,15);
 assert.equal(snapshot.recentMovements[0].createdAt,new Date(2026,0,20).toISOString());
 assert.equal(snapshot.recentMovements[14].createdAt,new Date(2026,0,6).toISOString());
});
