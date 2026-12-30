import { assertEquals, assertExists } from "jsr:@std/assert@1";
import { handleRequest } from "./index.ts";
import { BUYER_SHARE_CONSENT, buildOwnerWhatsAppDrafts } from "./policy.js";

const businessId = "11111111-1111-4111-8111-111111111111";
const requestId = "22222222-2222-4222-8222-222222222222";
const leadId = "33333333-3333-4333-8333-333333333333";
const ownerId = "44444444-4444-4444-8444-444444444444";
const phone = "919876543210";

function makeDb({ owner = true, validToken = true, withdrawalAppearsOnSecondRead = false } = {}) {
  const reads: string[] = [];
  let withdrawalReads = 0;
  const request = {
    id: requestId, category: "Cement", requirement: "Need 100 cement bags for house construction",
    customer_location: "Pimpri, Pune", customer_name: "Buyer One", phone,
    consent_at: new Date().toISOString(), consent_text: BUYER_SHARE_CONSENT,
    created_at: new Date(Date.now() - 86400000).toISOString(), consent_revoked_at: null,
    contact_verified_at: new Date().toISOString(), contact_verified_channel: "phone",
  };
  const business = { id: businessId, name: "Test Shop", owner_user_id: ownerId, public_listing_enabled: true, buyer_requests_enabled: true };
  const matches = [{ request_id: requestId, lead_id: leadId, match_score: 90, created_at: new Date().toISOString() }];
  const lead = { id: leadId, business_id: businessId, name: "Buyer One", phone, source: "UrbanLeads Buyer Request", qualification_status: "Qualified" };
  const db = {
    auth: { getUser: async (token: string) => validToken && token === "valid-token"
      ? { data: { user: { id: ownerId } }, error: null }
      : { data: { user: null }, error: new Error("invalid token") } },
    from(table: string) {
      reads.push(table);
      const q: any = {
        select() { return q; }, eq() { return q; }, in() { return q; }, order() { return q; },
        limit() { return q; }, not() { return q; }, is() { return q; },
        maybeSingle: async () => ({ data: owner ? business : null, error: null }),
        then(resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) {
          let data: unknown = [];
          if (table === "urbanleads_buyer_request_matches") data = matches;
          if (table === "urbanleads_buyer_requests") data = [request];
          if (table === "leads") data = [lead];
          if (table === "urbanleads_buyer_request_withdrawal_challenges") {
            withdrawalReads++;
            data = withdrawalAppearsOnSecondRead && withdrawalReads >= 2
              ? [{ request_id: requestId, verified_at: new Date().toISOString(), consumed_at: null }]
              : [];
          }
          return Promise.resolve({ data, error: null }).then(resolve, reject);
        },
      };
      return q;
    },
  };
  return { db, reads, get withdrawalReads() { return withdrawalReads; } };
}

const env = { get: (key: string) => key === "SUPABASE_URL" ? "https://example.supabase.co" : "service-role-test-key" };
const makeRequest = (authorization = "Bearer valid-token") => new Request("https://edge.test/drafts", {
  method: "POST", headers: { Authorization: authorization, Origin: "https://urbanbuying.com", "Content-Type": "application/json" },
  body: JSON.stringify({ business_id: businessId }),
});
const factoryFor = (db: unknown) => (_url: string, _key: string, _options: unknown) => db as never;

Deno.test("runtime handler rejects invalid bearer tokens before any tenant data query", async () => {
  const fixture = makeDb({ validToken: false });
  const response = await handleRequest(makeRequest("Bearer invalid"), factoryFor(fixture.db), env as never);
  assertEquals(response.status, 401);
  assertEquals(fixture.reads.length, 0);
  assertEquals(response.headers.get("Cache-Control"), "no-store");
});

Deno.test("runtime handler denies another owner's shop before reading Buyer Engine tables", async () => {
  const fixture = makeDb({ owner: false });
  const response = await handleRequest(makeRequest(), factoryFor(fixture.db), env as never);
  assertEquals(response.status, 404);
  assertEquals(fixture.reads, ["businesses"]);
});

Deno.test("runtime handler suppresses a draft when verified withdrawal appears during request", async () => {
  const fixture = makeDb({ withdrawalAppearsOnSecondRead: true });
  const response = await handleRequest(makeRequest(), factoryFor(fixture.db), env as never);
  const body = await response.json();
  assertEquals(response.status, 200);
  assertEquals(fixture.withdrawalReads, 2);
  assertEquals(body.drafts.length, 0);
  assertEquals(body.safe_to_send, false);
  assertExists(body.message);
});

function policyFixture(overrides: Record<string, unknown> = {}, matchOverrides: Record<string, unknown> = {}) {
  const now = Date.now();
  const request = {
    id: requestId, category: "Cement", requirement: "Need 100 cement bags for house construction",
    customer_location: "Pimpri, Pune", customer_name: "Buyer One", phone,
    consent_at: new Date(now - 3600000).toISOString(), consent_text: BUYER_SHARE_CONSENT,
    created_at: new Date(now - 86400000).toISOString(), consent_revoked_at: null,
    contact_verified_at: new Date(now - 7200000).toISOString(), contact_verified_channel: "phone",
    ...overrides,
  };
  const business = { id: businessId, name: "Test Shop", public_listing_enabled: true, buyer_requests_enabled: true };
  const match = { request_id: requestId, lead_id: leadId, match_score: 90, created_at: new Date(now - 3600000).toISOString(), ...matchOverrides };
  const lead = { id: leadId, business_id: businessId, name: "Buyer One", phone, source: "UrbanLeads Buyer Request", qualification_status: "Qualified" };
  return buildOwnerWhatsAppDrafts({ business, matches: [match], requests: [request], leads: [lead], now });
}

Deno.test("buyer drafts require both request and match signals to be fresh and not future-dated", () => {
  assertEquals(policyFixture().drafts.length, 1);
  assertEquals(policyFixture({ created_at: new Date(Date.now() - 22 * 86400000).toISOString() }).drafts.length, 0);
  assertEquals(policyFixture({}, { created_at: new Date(Date.now() - 22 * 86400000).toISOString() }).drafts.length, 0);
  assertEquals(policyFixture({ created_at: new Date(Date.now() + 60000).toISOString() }).drafts.length, 0);
  assertEquals(policyFixture({}, { created_at: new Date(Date.now() + 60000).toISOString() }).drafts.length, 0);
});

Deno.test("buyer drafts fail closed for revoked consent and future consent or OTP timestamps", () => {
  assertEquals(policyFixture({ consent_revoked_at: new Date().toISOString() }).drafts.length, 0);
  assertEquals(policyFixture({ consent_at: new Date(Date.now() + 60000).toISOString() }).drafts.length, 0);
  assertEquals(policyFixture({ contact_verified_at: new Date(Date.now() + 60000).toISOString() }).drafts.length, 0);
});
