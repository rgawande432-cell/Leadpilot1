import test from "node:test";
import assert from "node:assert/strict";
import {getReturnLotDispositionCapacity,buildReturnLotDispositionPayload} from "../../ai-dukaan/return-lot-disposition.js";

const item={id:"return-item-1",original_sale_item_id:"sale-item-1",product_id:"product-1",quantity:3};
const allocation={id:"allocation-1",sale_id:"sale-1",sale_item_id:"sale-item-1",product_id:"product-1",lot_id:"lot-1",location_id:"location-1",quantity:5};
const lot={id:"lot-1",expires_on:"2027-06-30"};
const existing=[{return_item_id:item.id,allocation_id:allocation.id,quantity:1,disposition:"restock"}];
const base={businessId:"business-1",returnItem:item,allocation,lot,existing,quantity:2,disposition:"quarantine",reason:"Customer return inspected",idempotencyKey:"return-disp-1",ownerConfirmed:true,today:"2026-12-29"};

test("partial and repeated dispositions consume both return-line and original-lot capacity",()=>{
 const capacity=getReturnLotDispositionCapacity(item,allocation,existing);
 assert.equal(capacity.remainingReturnQuantity,2);
 assert.equal(capacity.remainingAllocationQuantity,4);
 assert.equal(capacity.maxQuantity,2);
 assert.equal(buildReturnLotDispositionPayload(base).p_quantity,2);
});

test("disposition cannot exceed the posted return line quantity",()=>{
 assert.throws(()=>buildReturnLotDispositionPayload({...base,quantity:2.001}),/exceeds/);
});

test("disposition cannot exceed cumulative original lot allocation across return documents",()=>{
 const many=[{return_item_id:"other-return-item",allocation_id:allocation.id,quantity:4.5}];
 assert.equal(getReturnLotDispositionCapacity(item,allocation,many).maxQuantity,.5);
 assert.throws(()=>buildReturnLotDispositionPayload({...base,existing:many,quantity:.501}),/exceeds/);
});

test("expired lot cannot be restocked but can be quarantined",()=>{
 const expired={...lot,expires_on:"2026-12-28"};
 assert.throws(()=>buildReturnLotDispositionPayload({...base,lot:expired,disposition:"restock"}),/Expired goods/);
 assert.equal(buildReturnLotDispositionPayload({...base,lot:expired,disposition:"quarantine"}).p_disposition,"quarantine");
});

test("owner confirmation is mandatory",()=>{
 assert.throws(()=>buildReturnLotDispositionPayload({...base,ownerConfirmed:false}),/owner confirmation/);
});

test("return item cannot be mapped to another sale line or lot",()=>{
 assert.equal(getReturnLotDispositionCapacity(item,{...allocation,sale_item_id:"other"},existing).valid,false);
 assert.throws(()=>buildReturnLotDispositionPayload({...base,allocation:{...allocation,lot_id:"other-lot"}}),/must match/);
});

test("reason, disposition and idempotency key are validated",()=>{
 assert.throws(()=>buildReturnLotDispositionPayload({...base,reason:" "}),/reason/);
 assert.throws(()=>buildReturnLotDispositionPayload({...base,disposition:"saleable"}),/Choose restock/);
 assert.throws(()=>buildReturnLotDispositionPayload({...base,idempotencyKey:"short"}),/idempotency/);
});

test("capacity never becomes negative after stale or duplicated history",()=>{
 const rows=[{return_item_id:item.id,allocation_id:allocation.id,quantity:8}];
 const capacity=getReturnLotDispositionCapacity(item,allocation,rows);
 assert.equal(capacity.maxQuantity,0);
});
