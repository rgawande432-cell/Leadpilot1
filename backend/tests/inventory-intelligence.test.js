import test from "node:test";
import assert from "node:assert/strict";
import {buildQuarantineInventorySummary,getQuarantineReviewRisk,applyQuarantineToAvailableRows} from "../../ai-dukaan/inventory-intelligence.js";
import {buildShopTwinSnapshot} from "../../ai-dukaan/shop-twin.js";

const dispositions=[
 {id:"q1",product_id:"p1",location_id:"l1",quantity:4,disposition:"quarantine",occurred_at:"2026-12-01T10:00:00Z"},
 {id:"q2",product_id:"p1",location_id:"l1",quantity:2,disposition:"quarantine",occurred_at:"2026-12-20T10:00:00Z"},
 {id:"r1",product_id:"p1",location_id:"l1",quantity:100,disposition:"restock",occurred_at:"2026-12-20T10:00:00Z"}
];
const resolutions=[
 {disposition_id:"q1",quantity:1,resolution:"release"},
 {disposition_id:"q1",quantity:1,resolution:"writeoff"}
];

test("quarantine summary subtracts all append-only release/write-off events and ignores non-quarantine rows",()=>{
 const summary=buildQuarantineInventorySummary({dispositions,resolutions,today:"2026-12-30"});
 assert.equal(summary.byLocation.get("p1|l1"),4);
 assert.equal(summary.rows.length,2);
 assert.equal(summary.rows.find(x=>x.id==="q1").remaining_quarantined_quantity,2);
});

test("fully resolved quarantine disappears from outstanding owner review and saleable deduction",()=>{
 const summary=buildQuarantineInventorySummary({dispositions:[{...dispositions[0],quantity:2}],resolutions:[{disposition_id:"q1",quantity:2}]});
 assert.equal(summary.rows.length,0);
 assert.equal(summary.byLocation.has("p1|l1"),false);
});

test("reorder availability subtracts pending quarantine and recomputes lead-time suggestion",()=>{
 const summary=buildQuarantineInventorySummary({dispositions,resolutions});
 const [row]=applyQuarantineToAvailableRows([{product_id:"p1",location_id:"l1",available_quantity:10,reorder_level:5,avg_daily_demand_30d:2,supplier_lead_time_days:3,suggested_quantity:1}],summary);
 assert.equal(row.ledger_quantity,10);
 assert.equal(row.quarantined_quantity,4);
 assert.equal(row.available_quantity,6);
 assert.equal(row.suggested_quantity,5);
});

test("low-stock recommendation uses saleable balance, not gross ledger balance",()=>{
 const summary=buildQuarantineInventorySummary({dispositions:[{id:"q",product_id:"p1",location_id:"l1",quantity:7,disposition:"quarantine"}]});
 const [row]=applyQuarantineToAvailableRows([{product_id:"p1",location_id:"l1",available_quantity:10,alert_threshold:5,suggested_reorder_quantity:0}],summary);
 assert.equal(row.available_quantity,3);
 assert.equal(row.suggested_reorder_quantity,2);
});

test("quarantine review risk prioritizes expired, expiry-risk and ageing cases",()=>{
 assert.equal(getQuarantineReviewRisk({daysQuarantined:1,expiresOn:"2026-12-29",today:"2026-12-30"}).status,"expired");
 assert.equal(getQuarantineReviewRisk({daysQuarantined:1,expiresOn:"2027-01-10",today:"2026-12-30"}).status,"expiry_risk");
 assert.equal(getQuarantineReviewRisk({daysQuarantined:14,expiresOn:"2027-06-01",today:"2026-12-30"}).status,"review_overdue");
 assert.equal(getQuarantineReviewRisk({daysQuarantined:7,expiresOn:"2027-06-01",today:"2026-12-30"}).status,"ageing");
});

test("shop twin separates saleable, quarantined, expired and FEFO stock",()=>{
 const snapshot=buildShopTwinSnapshot({
  products:[{id:"p1",name:"Rice",base_unit:"kg",cost_price:10,reorder_level:5}],
  locations:[{id:"l1",name:"Main"}],
  balances:[{product_id:"p1",location_id:"l1",quantity:10}],
  quarantineDispositions:[{id:"q",product_id:"p1",location_id:"l1",quantity:3,disposition:"quarantine"}],
  quarantineResolutions:[{disposition_id:"q",quantity:1,resolution:"release"}],
  expiryLots:[
   {product_id:"p1",location_id:"l1",expires_on:"2027-01-10",remaining_quantity:5},
   {product_id:"p1",location_id:"l1",expires_on:"2026-12-29",remaining_quantity:4}
  ],
  today:"2026-12-30"
 });
 const line=snapshot.inventory[0];
 assert.equal(line.ledgerQuantity,10);
 assert.equal(line.quarantinedQuantity,2);
 assert.equal(line.fefoSaleableQuantity,5);
 assert.equal(line.quantity,5);
 assert.equal(snapshot.quarantinedUnits,2);
 assert.equal(snapshot.saleableUnits,5);
 assert.equal(snapshot.estimatedInventoryCost,50);
});
