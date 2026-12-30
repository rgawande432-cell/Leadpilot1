import test from "node:test";
import assert from "node:assert/strict";
import {getQuarantineResolutionCapacity,buildQuarantineResolutionPayload} from "../../ai-dukaan/return-quarantine-resolution.js";

const disposition={id:"q1",disposition:"quarantine",quantity:3,lot_id:"lot1"};
const lot={id:"lot1",expires_on:"2027-01-20",remaining_quantity:4,received_quantity:10};
const events=[{disposition_id:"q1",quantity:1}];

test("quarantine capacity subtracts append-only prior release/write-off events",()=>{
 const cap=getQuarantineResolutionCapacity(disposition,events);
 assert.equal(cap.resolvedQuantity,1);assert.equal(cap.remainingQuantity,2);
});
test("owner-approved partial release references original quarantine and lot",()=>{
 const payload=buildQuarantineResolutionPayload({businessId:"b1",disposition,lot,existing:events,quantity:1,resolution:"release",reason:"Seal intact after inspection",idempotencyKey:"release-0001",ownerConfirmed:true,today:"2027-01-01"});
 assert.equal(payload.p_disposition_id,"q1");assert.equal(payload.p_resolution,"release");assert.equal(payload.p_quantity,1);
});
test("expired stock can never be released",()=>{
 assert.throws(()=>buildQuarantineResolutionPayload({businessId:"b1",disposition,lot:{...lot,expires_on:"2026-12-31"},quantity:1,resolution:"release",reason:"checked",idempotencyKey:"release-0002",ownerConfirmed:true,today:"2027-01-01"}),/Expired goods/);
});
test("resolution cannot exceed remaining quarantine",()=>{
 assert.throws(()=>buildQuarantineResolutionPayload({businessId:"b1",disposition,lot,existing:events,quantity:2.001,resolution:"writeoff",reason:"damaged",idempotencyKey:"writeoff-0001",ownerConfirmed:true}),/remaining quarantined/);
});
test("release cannot exceed original received quantity",()=>{
 assert.throws(()=>buildQuarantineResolutionPayload({businessId:"b1",disposition,lot:{...lot,remaining_quantity:9},quantity:2,resolution:"release",reason:"ok",idempotencyKey:"release-0003",ownerConfirmed:true}),/original lot received/);
});
test("owner confirmation and valid reason are mandatory",()=>{
 const base={businessId:"b1",disposition,lot,quantity:1,resolution:"writeoff",reason:"damage",idempotencyKey:"writeoff-0002"};
 assert.throws(()=>buildQuarantineResolutionPayload({...base,ownerConfirmed:false}),/confirmation/);
 assert.throws(()=>buildQuarantineResolutionPayload({...base,ownerConfirmed:true,reason:"  "}),/reason/);
});
