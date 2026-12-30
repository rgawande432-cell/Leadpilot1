import test from "node:test";
import assert from "node:assert/strict";
import {buildStockCountPreview} from "../../ai-dukaan/stock-count.js";

test("non-lot count compares saleable stock while preserving quarantine",()=>{
 const p=buildStockCountPreview({grossQuantity:12,quarantinedQuantity:3,countedQuantity:8});
 assert.equal(p.saleableQuantity,9);assert.equal(p.currentCountBasis,9);assert.equal(p.variance,-1);
 assert.equal(p.grossAfter,11);assert.equal(p.saleableAfter,8);assert.equal(p.quarantinedQuantity,3);
});
test("tracked stock requires an exact lot and counts only that lot",()=>{
 const lots=[{id:"a",lot_code:"EARLY",expires_on:"2099-01-01",remaining_quantity:4},{id:"b",lot_code:"EXPIRED",expires_on:"2000-01-01",remaining_quantity:2}];
 assert.throws(()=>buildStockCountPreview({grossQuantity:10,quarantinedQuantity:2,lots,countedQuantity:3}),/Select one exact/);
 const p=buildStockCountPreview({grossQuantity:10,quarantinedQuantity:2,lots,selectedLotId:"a",countedQuantity:3});
 assert.equal(p.currentCountBasis,4);assert.equal(p.variance,-1);assert.equal(p.fefoSaleableQuantity,4);assert.equal(p.lotCode,"EARLY");
});
test("expired lots remain outside FEFO saleable count basis",()=>{
 const p=buildStockCountPreview({grossQuantity:7,quarantinedQuantity:1,lots:[{id:"x",lot_code:"OLD",expires_on:"2000-01-01",remaining_quantity:6}],selectedLotId:"x",countedQuantity:6});
 assert.equal(p.fefoSaleableQuantity,0);assert.equal(p.lotExpiry,"2000-01-01");
});
test("invalid or impossible quarantine snapshots fail closed",()=>{
 assert.throws(()=>buildStockCountPreview({grossQuantity:2,quarantinedQuantity:3,countedQuantity:1}),/Invalid/);
 assert.throws(()=>buildStockCountPreview({grossQuantity:2,quarantinedQuantity:0,countedQuantity:-1}),/Invalid/);
});
