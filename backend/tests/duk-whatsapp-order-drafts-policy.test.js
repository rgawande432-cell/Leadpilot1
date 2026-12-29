import test from "node:test";
import assert from "node:assert/strict";
import { buildOwnerWhatsAppDrafts, BUYER_SHARE_CONSENT } from "../../supabase/functions/duk-whatsapp-order-drafts/policy.js";

const now = Date.parse("2026-12-29T12:00:00.000Z");
const business = { id:"22222222-2222-4222-8222-222222222222", name:"Disposable Test Shop", public_listing_enabled:true, buyer_requests_enabled:true };
const request = (overrides={}) => ({
  id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", category:"Cement",
  requirement:"Need 100 cement bags for home construction", customer_location:"Pimpri, Pune",
  customer_name:"Test Buyer", phone:"919876543210", consent_at:"2026-12-28T12:00:00.000Z",
  consent_text:BUYER_SHARE_CONSENT, created_at:"2026-12-28T12:00:00.000Z",
  consent_revoked_at:null, contact_verified_at:"2026-12-28T12:00:00.000Z",
  contact_verified_channel:"phone", ...overrides
});
const lead = (overrides={}) => ({
  id:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", business_id:business.id,
  name:"Test Buyer", phone:"919876543210", source:"UrbanLeads Buyer Request",
  qualification_status:"Qualified", ...overrides
});
const match = (overrides={}) => ({
  request_id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  lead_id:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", match_score:90,
  created_at:"2026-12-28T12:00:00.000Z", ...overrides
});
const build = (overrides={}) => buildOwnerWhatsAppDrafts({
  business, matches:[match()], requests:[request()], leads:[lead()], now, ...overrides
});

test("eligible, fresh, consented and phone-verified buyer produces owner-review draft only",()=>{
 const result=build();
 assert.equal(result.drafts.length,1);
 assert.equal(result.safeToSend,false);
 assert.equal(result.requiresOwnerApproval,true);
 assert.equal(result.drafts[0].safeToSend,false);
 assert.equal(result.drafts[0].status,"awaiting_owner_approval");
});

test("shop opt-out fails closed",()=>{
 const result=build({business:{...business,buyer_requests_enabled:false}});
 assert.equal(result.ok,false);
 assert.deepEqual(result.drafts,[]);
});

test("stale, future-dated, revoked, unverified and non-phone requests are excluded",()=>{
 for (const req of [
   request({created_at:"2026-12-01T00:00:00.000Z"}),
   request({created_at:"2026-12-30T00:00:00.000Z"}),
   request({consent_revoked_at:"2026-12-29T00:00:00.000Z"}),
   request({contact_verified_at:null}),
   request({contact_verified_channel:"email"})
 ]) {
   assert.equal(build({requests:[req]}).drafts.length,0);
 }
});

test("consent mismatch, phone mismatch, missing locality and pending withdrawal suppress draft",()=>{
 assert.equal(build({requests:[request({consent_text:"different wording"})]}).drafts.length,0);
 assert.equal(build({leads:[lead({phone:"919999999999"})]}).drafts.length,0);
 assert.equal(build({requests:[request({customer_location:""})]}).drafts.length,0);
 assert.equal(build({pendingWithdrawals:[{request_id:request().id}]}).drafts.length,0);
});

test("duplicate matches for one buyer create one draft and never authorize sending",()=>{
 const result=build({matches:[match(),match({match_score:95})]});
 assert.equal(result.drafts.length,1);
 assert.equal(result.safeToSend,false);
 assert.equal(result.drafts[0].safeToSend,false);
});
