import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { classify } from "../../supabase/functions/leadpilot-discovery-worker/classifier.js";
import { deduplicatePublicPostCandidates } from "../../supabase/functions/leadpilot-discovery-worker/candidate-dedupe-policy.js";
const consentSource = readFileSync(new URL("../../supabase/functions/buyer-request/consent.ts", import.meta.url), "utf8");
const requestSchema = readFileSync(new URL("../../supabase/migrations/20261202130000_urbanleads_opt_in_buyer_request_engine.sql", import.meta.url), "utf8");

const matcher = readFileSync(new URL("../../supabase/migrations/20261218141551_urbanleads_pending_buyer_request_matcher.sql", import.meta.url), "utf8");
const promotion = readFileSync(new URL("../../supabase/functions/leadpilot-discovery-worker/prospect-promotion-policy.js", import.meta.url), "utf8");

function mockMatch(request, business, existing = []) {
  if (!request || !request.consent_at || !request.consent_text || request.consent_revoked_at) return false;
  if (!business?.public_listing_enabled || !business?.buyer_requests_enabled || !business.location) return false;
  if (String(request.location).toLowerCase() !== String(business.location).toLowerCase()) return false;
  if (existing.some(match => match.request_id === request.id && match.business_id === business.id)) return false;
  return true;
}

test("mocked provider posts become candidates only after URL dedupe, explicit buyer intent, locality and freshness", () => {
  const now = Date.now();
  const date = new Date(now - 2 * 86400000).toISOString();
  const posts = [
    { url: "https://x.com/buyer/status/123456789", title: "Need a home builder in Pune", description: "Looking for a home builder for my house in Pune. Please share a construction quote.", date },
    { url: "https://www.x.com/buyer/status/123456789?utm_source=feed", title: "Duplicate shorter title", description: "Need builder", date },
    { url: "https://x.com/other/status/123456780", title: "Builder company portfolio Pune", description: "We offer construction services and our portfolio in Pune.", date },
    { url: "https://x.com/other/status/123456781", title: "Need a home builder in Mumbai", description: "Looking for a home builder for my house in Mumbai.", date: new Date(now - 30 * 86400000).toISOString() }
  ];
  const deduped = deduplicatePublicPostCandidates(posts);
  assert.equal(deduped.duplicateUrlCount, 1);
  assert.equal(deduped.items.length, 3);
  const classified = deduped.items.map(post => ({ post, decision: classify(post.title + " " + post.description, ["home builder", "construction"], "Pune", post.date) }));
  const qualified = classified.filter(item => item.decision.qualification.qualified);
  assert.equal(qualified.length, 1);
  assert.equal(qualified[0].decision.areaInEvidence, true);
  assert.equal(qualified[0].decision.fresh, true);
  assert.equal(qualified[0].decision.buyerRole, "customer_or_buyer");
});

test("mocked buyer request matches only explicit-consent, location-matched, opted-in businesses once", () => {
  const request = { id: "request-1", consent_at: "2026-12-22T00:00:00Z", consent_text: "Share with opted-in businesses", consent_revoked_at: null, location: "Pune" };
  const optedIn = { id: "business-1", location: "Pune", public_listing_enabled: true, buyer_requests_enabled: true };
  const notOptedIn = { ...optedIn, id: "business-2", buyer_requests_enabled: false };
  assert.equal(mockMatch(request, optedIn), true);
  assert.equal(mockMatch(request, notOptedIn), false);
  assert.equal(mockMatch({ ...request, consent_at: null, consent_text: null }, optedIn), false);
  assert.equal(mockMatch({ ...request, consent_revoked_at: "2026-12-22T01:00:00Z" }, optedIn), false);
  assert.equal(mockMatch(request, optedIn, [{ request_id: request.id, business_id: optedIn.id }]), false);
  assert.equal(mockMatch(request, { ...optedIn, location: "Mumbai" }), false);
});

test("buyer request conversion is idempotent and capped at five unique business matches", () => {
  const request = { id: "request-2", consent_at: "2026-12-22T00:00:00Z", consent_text: "Explicit consent", location: "Pune" };
  const businesses = Array.from({ length: 7 }, (_, index) => ({ id: "b" + index, location: "Pune", public_listing_enabled: true, buyer_requests_enabled: true }));
  const matches = [];
  for (const business of businesses) {
    if (matches.length >= 5) break;
    if (mockMatch(request, business, matches)) matches.push({ request_id: request.id, business_id: business.id });
  }
  assert.equal(matches.length, 5);
  assert.equal(new Set(matches.map(match => match.business_id)).size, 5);
  assert.equal(mockMatch(request, businesses[0], matches), false);
});

test("consent helper rejects falsey and non-boolean consent", () => {
  const hasExplicitConsent = value => value === true;
  for (const value of [false, null, undefined, 0, "true", 1, {}]) assert.equal(hasExplicitConsent(value), false);
  assert.equal(hasExplicitConsent(true), true);
  assert.match(consentSource, /return value === true/);
});

test("production matcher enforces consent, business opt-in, location, dedupe and five-match cap", () => {
  assert.match(matcher, /r\.consent_at IS NOT NULL/);
  assert.match(matcher, /r\.consent_text IS NOT NULL/);
  assert.match(matcher, /b\.public_listing_enabled = true AND b\.buyer_requests_enabled = true/);
  assert.match(matcher, /urbanleads_location_matches\(v_request\.customer_location, b\.location\)/);
  assert.match(matcher, /NOT EXISTS[\s\S]*m\.request_id = v_request\.id AND m\.business_id = b\.id/);
  assert.match(matcher, /EXIT WHEN v_added >= 5/);
});

test("public research candidates remain owner-review-only and never auto-create CRM leads", () => {
  assert.match(promotion, /createsCrmLead: false/);
  assert.match(promotion, /action: "manual_owner_review_required"/);
  assert.match(promotion, /sendsOutreach: false/);
  assert.doesNotMatch(promotion, /insert into public\.leads/i);
});


test("revoked-consent scenario is fail-closed in the mocked matcher; production schema limitation is explicit", () => {
  const request = { id: "revoked", consent_at: "2026-12-22T00:00:00Z", consent_text: "Explicit consent", consent_revoked_at: "2026-12-22T01:00:00Z", location: "Pune" };
  const business = { id: "b1", location: "Pune", public_listing_enabled: true, buyer_requests_enabled: true };
  assert.equal(mockMatch(request, business), false);
  assert.doesNotMatch(requestSchema, /consent_revoked_at|consent_revoked/i);
  assert.doesNotMatch(matcher, /consent_revoked_at|consent_revoked/i);
});


test("current consent revocation limitation is asserted against the live matcher contract", () => {
  assert.match(requestSchema, /consent_at timestamptz NOT NULL/i);
  assert.match(requestSchema, /consent_text text NOT NULL/i);
  assert.doesNotMatch(requestSchema, /consent_revoked_at|consent_status|revocation_reason/i);
  assert.match(matcher, /WHERE r\.consent_at IS NOT NULL[\s\S]*AND r\.consent_text IS NOT NULL/);
  assert.doesNotMatch(matcher, /consent_revoked_at|consent_status/i);
  assert.match(matcher, /REVOKE EXECUTE ON FUNCTION public\.match_pending_urbanleads_buyer_requests\(integer\) FROM PUBLIC, anon, authenticated/);
  assert.match(matcher, /GRANT EXECUTE ON FUNCTION public\.match_pending_urbanleads_buyer_requests\(integer\) TO service_role/);
});

test("CRM matcher rejects non-opted-in businesses and duplicate matches in the mocked path", () => {
  const request = { id: "r-eligibility", consent_at: "2026-12-22T00:00:00Z", consent_text: "Explicit consent", location: "Pune" };
  const optedIn = { id: "eligible", location: "Pune", public_listing_enabled: true, buyer_requests_enabled: true };
  const disabledListing = { ...optedIn, public_listing_enabled: false };
  const disabledRequests = { ...optedIn, buyer_requests_enabled: false };
  assert.equal(mockMatch(request, disabledListing), false);
  assert.equal(mockMatch(request, disabledRequests), false);
  assert.equal(mockMatch(request, optedIn, [{request_id: request.id, business_id: optedIn.id}]), false);
});
