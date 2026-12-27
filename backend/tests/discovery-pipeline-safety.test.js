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

test("universal buyer-request endpoint enforces consent before RPC and timestamps server-side", () => {
  const endpoint = readFileSync(new URL("../../supabase/functions/buyer-request/index.ts", import.meta.url), "utf8");
  const consentGuard = endpoint.indexOf("if (!hasExplicitBuyerRequestConsent(raw.consent))");
  const rpcCall = endpoint.indexOf('db.rpc("consume_urbanleads_buyer_request_otp_proof"');
  assert.ok(consentGuard >= 0 && rpcCall > consentGuard);
  assert.match(endpoint, /hasExplicitBuyerRequestConsent\(raw\.consent\)/);
  assert.match(endpoint, /consent_at: new Date\(\)\.toISOString\(\)/);
  assert.match(endpoint, /raw\.consent/);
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
  const dedupePolicy = readFileSync(new URL("../../supabase/functions/leadpilot-discovery-worker/raw-research-dedupe-policy.js", import.meta.url), "utf8");
  assert.match(dedupePolicy, /resolveSourcePublicationDate\(winner\)\s*\|\|\s*resolveSourcePublicationDate\(other\)/);
  assert.match(dedupePolicy, /unique\.set\(normalizedUrl/);
});

test("raw and candidate research persistence normalize provider alternate publication date fields", () => {
  const normalizedDateMappings = worker.match(/published_at:validRawPublicationDate\(item\)\.slice\(0,100\),classification:"research_unqualified"/g) || [];
  assert.equal(normalizedDateMappings.length, 2, "both raw search and candidate research rows must preserve alternate dates");
});

test("SearXNG non-post results persist as research only and never enter buyer qualification", () => {
  const adapter = readFileSync(new URL("../../supabase/functions/leadpilot-discovery-worker/searxng-adapter.js", import.meta.url), "utf8");
  assert.match(adapter, /import \{ isSafeRawSearchUrl \} from "\.\/raw-search-policy\.js"/);
  assert.match(adapter, /rawResearchResults\.length >= 400/);
  assert.match(worker, /const researchOnlyResults=\[\.\.\.all,\.\.\.\(Array\.isArray\(searxngStats\.rawResearchResults\)/);
  assert.match(worker, /deduplicateRawResearchResults\(researchOnlyResults,100\)/);
  const dedupePolicy = readFileSync(new URL("../../supabase/functions/leadpilot-discovery-worker/raw-research-dedupe-policy.js", import.meta.url), "utf8");
  assert.match(dedupePolicy, /isSafeRawSearchUrl\(url\.href\)/);
  assert.match(worker, /const candidateDedupe=deduplicatePublicPostCandidates\(all\)/);
  assert.match(worker, /const candidates=candidateDedupe\.items\.slice\(0,60\)/);
  assert.match(worker, /classification:"research_unqualified"/);
});

test("research persistence failures fail the run and enter retry handling", () => {
  assert.match(worker, /persistenceFailed=true/);
  assert.match(worker, /const runFailed=providerFailed\|\|persistenceFailed/);
  assert.match(worker, /const runStatus=runFailed\?"failed":"completed"/);
  assert.match(worker, /const retryDecision=runFailed\?evaluateDiscoveryRetry/);
  assert.match(worker, /const retryQueuePatch=runFailed\?buildDiscoveryRetryQueuePatch/);
});

test("provider funnel telemetry is based only on strict public-post candidates", () => {
  assert.match(worker, /const providerFunnelCounts:Record<string,any>=\{\}/);
  assert.match(worker, /providerBucket\.url_deduped_candidates\+\+/);
  assert.match(worker, /providerBucket\.buyer_authored_posts\+\+/);
  assert.match(worker, /providerBucket\.explicit_b2c_intent_posts\+\+/);
  assert.match(worker, /providerBucket\.qualified_candidates\+\+/);
  const observabilityPolicy = readFileSync(new URL("../../supabase/functions/leadpilot-discovery-worker/discovery-run-observability-policy.js", import.meta.url), "utf8");
  assert.match(observabilityPolicy, /provider_funnel: safeProviderFunnel\(input\.providerFunnel\)/);
  assert.match(worker, /const candidates=candidateDedupe\.items\.slice\(0,60\)/);
});

test("raw research persistence errors cannot be reported as successful runs", () => {
  assert.match(worker, /error_summary:runFailed\?failureNote:null/);
  assert.match(worker, /const retryDecision=runFailed\?evaluateDiscoveryRetry/);
  assert.match(worker, /const retryQueuePatch=runFailed\?buildDiscoveryRetryQueuePatch/);
});

test("provider error details are not persisted in source-health or run summaries", () => {
  assert.match(worker, /const providerErrorClass=buildDiscoveryRunObservability\(\{providerError:providerErrors\.join\(" \| "\)\}\)\.provider_error_class/);
  assert.match(worker, /Provider error class: "\+providerErrorClass/);
  assert.doesNotMatch(worker, /providerErrors\.slice\(0,5\)\.join\(" \| "\)/);
  assert.doesNotMatch(worker, /error_summary:runFailed\?failureNote:null[\s\S]{0,200}providerErrors\.join/);
});
