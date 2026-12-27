import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync(new URL("../../supabase/functions/leadpilot-discovery-worker/index.ts", import.meta.url), "utf8");
const intake = readFileSync(new URL("../../supabase/functions/submit-lead/index.ts", import.meta.url), "utf8");

test("public-post discovery stores signals and review candidates, never CRM leads", () => {
  assert.match(worker, /from\("ai_discovery_signals"\)\.upsert/);
  assert.match(worker, /from\("leadpilot_public_prospects"\)\.upsert/);
  assert.match(worker, /verified_leads_created:0/);
  assert.doesNotMatch(worker, /from\("leads"\)\.insert/);
});

test("public-post candidates remain explicitly unverified", () => {
  assert.match(worker, /status:"needs_contact_verification"/);
  assert.match(worker, /contact_verification_status:"manual_verification_required"/);
  assert.match(worker, /no contact is inferred and no lead is confirmed automatically/);
});

test("direct enquiry intake requires explicit consent before database writes", () => {
  const consentGuard = intake.indexOf('if (!consent) return respond(400');
  const firstDatabaseWrite = intake.indexOf('.from("leads").insert');
  assert.ok(consentGuard >= 0 && firstDatabaseWrite > consentGuard);
  assert.match(intake, /const consent = body\.consent === true/);
});

test("direct enquiry intake validates a real contact channel and bounded message", () => {
  assert.match(intake, /\(!phone && !email\)/);
  assert.match(intake, /message\.length > 2000/);
  assert.match(intake, /leadpilot_public_enquiry_duplicate/);
  assert.match(intake, /leadpilot_check_intake_rate/);
});

test("universal buyer-request endpoint enforces consent and verified OTP before the atomic submit RPC", () => {
  const endpoint = readFileSync(new URL("../../supabase/functions/buyer-request/index.ts", import.meta.url), "utf8");
  const flow = readFileSync(new URL("../../supabase/functions/buyer-request/otp-flow.ts", import.meta.url), "utf8");
  const consentGuard = endpoint.indexOf("if (!hasExplicitBuyerRequestConsent(payload.consent))");
  const verifiedSubmit = endpoint.indexOf("submitBuyerRequestWithVerifiedOtp(");
  assert.ok(consentGuard >= 0 && verifiedSubmit > consentGuard);
  assert.match(endpoint, /hasExplicitBuyerRequestConsent\(payload\.consent\)/);
  assert.match(endpoint, /consent_at: new Date\(\)\.toISOString\(\)/);
  assert.match(endpoint, /payload\.consent/);
  assert.match(endpoint, /otp_challenge_id/);
  assert.match(flow, /submit_urbanleads_buyer_request_verified/);
  assert.match(flow, /Verified buyer contact proof is required/);
});

test("buyer-request consent helper accepts only explicit boolean true", () => {
  const consent = readFileSync(new URL("../../supabase/functions/buyer-request/consent.ts", import.meta.url), "utf8");
  assert.match(consent, /return value === true/);
});

test("Tavily results append to shared discovery results instead of overwriting earlier providers", () => {
  const worker = readFileSync(new URL("../../supabase/functions/leadpilot-discovery-worker/index.ts", import.meta.url), "utf8");
  const tavilyCall = worker.indexOf("searchTavilyCustomerPosts(platformQuery+queries[0])");
  assert.ok(tavilyCall >= 0);
  const aggregation = worker.slice(tavilyCall, tavilyCall + 180);
  assert.match(aggregation, /all\.push\(\.\.\.results\)/);
  assert.doesNotMatch(aggregation, /all\s*=\s*results/);
});


test("worker searches all four approved public-post hosts within its four-query SearXNG budget", () => {
  assert.match(worker, /selectBalancedPublicPostSearchQueries\(targetedQueries,rotationSeed,4\)/);
  assert.match(worker, /searxngQueries=balancedHostQueries\.slice\(0,4\)/);
  assert.doesNotMatch(worker, /categoryBuyerLane/);
});

test("free-first worker keeps paid Tavily disabled while approved Bluesky and SearXNG execute independently", () => {
  assert.match(worker, /const tavilyApproved=false/);
  assert.match(worker, /if\(searxngApproved\)/);
  assert.match(worker, /if\(blueskyApproved\)/);
  assert.doesNotMatch(worker, /if\(searxngApproved\s*&&\s*blueskyApproved\)\s*\{[\s\S]{0,500}searchBlueskyCustomerPosts/);
});


test("raw search duplicate merge preserves valid publication dates from either provider result", () => {
  assert.match(worker, /import \{ resolveSourcePublicationDate \} from "\.\/source-publication-date-policy\.js"/);
  assert.match(worker, /validRawPublicationDate=\(value:any\)=>resolveSourcePublicationDate\(value\)/);
  assert.match(worker, /const date=validRawPublicationDate\(winner\)\|\|validRawPublicationDate\(other\)/);
  assert.match(worker, /rawUnique\.set\(u\.href,\{\.\.\.winner,url:u\.href,\.\.\.\(date\?\{date\}:\{\}\)\}\)/);
});

test("raw and candidate research persistence normalize provider alternate publication date fields", () => {
  const normalizedDateMappings = worker.match(/published_at:validRawPublicationDate\(item\)\.slice\(0,100\),classification:"research_unqualified"/g) || [];
  assert.equal(normalizedDateMappings.length, 2, "both raw search and candidate research rows must preserve alternate dates");
});
