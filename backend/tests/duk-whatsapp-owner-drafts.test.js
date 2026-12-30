import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildOwnerWhatsAppDrafts, BUYER_SHARE_CONSENT } from "../../supabase/functions/duk-whatsapp-order-drafts/policy.js";

const now = Date.parse("2026-12-24T12:00:00.000Z");
const business = { id: "22222222-2222-4222-8222-222222222222", name: "Pimpri General Store", public_listing_enabled: true, buyer_requests_enabled: true };
const request = (id = "req-1", changes = {}) => ({
  id, category: "Grocery", requirement: "I need 20 kg rice delivered to my shop this week.",
  customer_location: "Pimpri, Pune", customer_name: "Asha", phone: "+91 98765 43210",
  consent_at: "2026-12-24T10:00:00.000Z", consent_text: BUYER_SHARE_CONSENT,
  created_at: "2026-12-24T10:00:00.000Z", consent_revoked_at: null,
  contact_verified_at: "2026-12-24T10:02:00.000Z", contact_verified_channel: "phone",
  ...changes
});
const lead = (id = "lead-1", changes = {}) => ({
  id, business_id: business.id, name: "Asha", phone: "+91 98765 43210",
  source: "UrbanLeads Buyer Request", qualification_status: "Unreviewed", ...changes
});
const match = (requestId = "req-1", leadId = "lead-1", changes = {}) => ({
  request_id: requestId, lead_id: leadId, match_score: 88, created_at: "2026-12-24T11:00:00.000Z", ...changes
});
const valid = (changes = {}) => ({
  business, matches: [match()], requests: [request()], leads: [lead()],
  pendingWithdrawals: [], now, ...changes
});

test("builds a draft only from an OTP-verified, consented, active Buyer Engine match", () => {
  const result = buildOwnerWhatsAppDrafts(valid());
  assert.equal(result.ok, true);
  assert.equal(result.drafts.length, 1);
  assert.equal(result.drafts[0].buyerPhone, "919876543210");
  assert.match(result.drafts[0].message, /Pimpri General Store/);
  assert.match(result.drafts[0].message, /20 kg rice/);
  assert.equal(result.drafts[0].status, "awaiting_owner_approval");
  assert.equal(result.drafts[0].safeToSend, false);
  assert.equal(result.safeToSend, false);
  assert.equal(result.requiresOwnerApproval, true);
});

test("requires current supplier public-listing and buyer-request opt-in", () => {
  for (const changes of [{ public_listing_enabled: false }, { buyer_requests_enabled: false }]) {
    assert.equal(buildOwnerWhatsAppDrafts(valid({ business: { ...business, ...changes } })).drafts.length, 0);
  }
});

test("rejects unverified, email-only, revoked or non-canonical buyer consent", () => {
  const changes = [
    { contact_verified_at: null },
    { contact_verified_channel: "email" },
    { consent_revoked_at: "2026-12-24T11:00:00.000Z" },
    { consent_text: "Consent was checked" },
    { phone: null },
  ];
  for (const change of changes) {
    assert.equal(buildOwnerWhatsAppDrafts(valid({ requests: [request("req-1", change)] })).drafts.length, 0);
  }
});

test("holds requests while verified privacy withdrawal is pending", () => {
  const result = buildOwnerWhatsAppDrafts(valid({
    pendingWithdrawals: [{ request_id: "req-1", verified_at: "2026-12-24T11:00:00.000Z", consumed_at: null }]
  }));
  assert.equal(result.drafts.length, 0);
});

test("rejects expired, future-dated and non-Buyer-Engine leads", () => {
  for (const created_at of ["2026-12-01T11:59:59.000Z", "2026-12-25T00:00:00.000Z"]) {
    assert.equal(buildOwnerWhatsAppDrafts(valid({ requests: [request("req-1", { created_at })] })).drafts.length, 0);
  }
  assert.equal(buildOwnerWhatsAppDrafts(valid({ leads: [lead("lead-1", { source: "Website Form" })] })).drafts.length, 0);
  assert.equal(buildOwnerWhatsAppDrafts(valid({ leads: [lead("lead-1", { business_id: "other-business" })] })).drafts.length, 0);
  assert.equal(buildOwnerWhatsAppDrafts(valid({ leads: [lead("lead-1", { qualification_status: "Consent revoked" })] })).drafts.length, 0);
});

test("deduplicates repeated matches and caps the owner result at fifty", () => {
  const requests = Array.from({ length: 60 }, (_, i) => request("req-" + i));
  const leads = Array.from({ length: 60 }, (_, i) => lead("lead-" + i));
  const matches = requests.flatMap((r, i) => [match(r.id, leads[i].id), match(r.id, leads[i].id)]);
  const result = buildOwnerWhatsAppDrafts(valid({ requests, leads, matches }));
  assert.equal(result.drafts.length, 50);
  assert.equal(new Set(result.drafts.map(d => d.requestRef)).size, 50);
});

test("concurrent repeated preparation is read-only and deterministic", async () => {
  const results = await Promise.all(Array.from({ length: 20 }, () => Promise.resolve(buildOwnerWhatsAppDrafts(valid()))));
  for (const result of results) assert.deepEqual(result.drafts, results[0].drafts);
});

test("edge endpoint authenticates owner, scopes every query to the matched tenant, and never exposes buyer data or send APIs", () => {
  const source = readFileSync(new URL("../../supabase/functions/duk-whatsapp-order-drafts/index.ts", import.meta.url), "utf8");
  assert.ok(source.includes("db.auth.getUser(token)"));
  assert.ok(source.includes('.eq("id", businessId).eq("owner_user_id", user.id)'));
  assert.ok(source.includes('.eq("business_id", businessId).order("created_at"'));
  assert.ok(source.includes('.in("id", requestIds)'));
  assert.ok(source.includes('.eq("business_id", businessId).eq("source", "UrbanLeads Buyer Request").in("id", leadIds)'));
  assert.ok(source.includes('.not("verified_at", "is", null).is("consumed_at", null)'));
  assert.ok(source.includes("consent_revoked_at"));
  assert.ok(!source.includes("user_metadata") && !source.includes("raw_user_meta_data"));
  assert.ok(!/whatsapp\.com\/send|messages\.create|sendMessage|fetch\s*\(/i.test(source));
});

test("AI Dukaan browser UI calls the server function, never queries private buyer tables, and requires approval", () => {
  const html = readFileSync(new URL("../../ai-dukaan-manager.html", import.meta.url), "utf8");
  assert.match(html, /functions\.invoke\("duk-whatsapp-order-drafts"/);
  assert.doesNotMatch(html, /\.from\(["']urbanleads_buyer_requests["']\)/);
  assert.doesNotMatch(html, /\.from\(["']urbanleads_buyer_request_matches["']\)/);
  assert.match(html, /Approve draft & copy message/);
  assert.match(html, /safe_to_send/);
});
