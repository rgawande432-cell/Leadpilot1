import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {assessHumanReview,validateHumanReviewSubmission,isHttpsEvidenceUrl,isApprovedPublicPostUrl} from "../../supabase/functions/human-intelligence-agent/policy.js";
const edge=readFileSync(new URL("../../supabase/functions/human-intelligence-agent/index.ts",import.meta.url),"utf8");
const migration=readFileSync(new URL("../../supabase/migrations/20261218170000_human_intelligence_review_ledger.sql",import.meta.url),"utf8");
const html=readFileSync(new URL("../../index.html",import.meta.url),"utf8");
const fixture={
 business:{business_type:"Furniture",niche:"sofa",location:"Pune"},
 prospect:{id:"p1",business_id:"b1",source_url:"https://x.com/customer/status/1234567890",status:"contact_verified",contact_verified_at:"2026-12-17T10:00:00Z",contact_verification_method:"phone_call",contact_verification_note:"Owner spoke with customer and confirmed current contact details.",location_evidence:{matched:true,matches:[{city:"Pune",state:"Maharashtra",evidence:"source_text_exact_city"}]}},
 signal:{id:"s1",intent_type:"explicit",signal_date:"2026-12-17",source_url:"https://x.com/customer/status/1234567890",location_evidence:{matched:false,matches:[]}}
};
test("HTTPS evidence URLs reject credentials, local hosts and non-HTTPS schemes",()=>{
 assert.equal(isHttpsEvidenceUrl("https://source.example/post"),true);
 assert.equal(isApprovedPublicPostUrl("https://x.com/customer/status/1234567890"),true);
 assert.equal(isApprovedPublicPostUrl("https://bsky.app/profile/customer.bsky.social/post/abc123"),true);
 assert.equal(isApprovedPublicPostUrl("https://linkedin.com/in/customer"),false);
 assert.equal(isApprovedPublicPostUrl("https://99acres.com/property/example"),false);
 assert.equal(isApprovedPublicPostUrl("https://x.com/customer"),false);
 assert.equal(isHttpsEvidenceUrl("http://source.example/post"),false);
 assert.equal(isHttpsEvidenceUrl("https://user:pass@source.example/post"),false);
 assert.equal(isHttpsEvidenceUrl("https://localhost/post"),false);
});
test("human intelligence assessment is ready only with fresh explicit, local and owner-verified evidence",()=>{
 const result=assessHumanReview({...fixture,now:Date.parse("2026-12-18T10:00:00Z")});
 assert.equal(result.recommendation,"ready_for_human_decision");
 assert.deepEqual(result.warnings,[]);
 assert.equal(result.sideEffects.createsCrmLead,false);
});
test("rejects arbitrary HTTPS pages as Human Intelligence source evidence",()=>{
 const bad=assessHumanReview({...fixture,prospect:{...fixture.prospect,source_url:"https://99acres.com/property/example"},signal:{...fixture.signal,source_url:"https://99acres.com/property/example"},now:Date.parse("2026-12-18T10:00:00Z")});
 assert.ok(bad.warnings.includes("source_url_valid"));
});
test("supports the actual discovery worker location-evidence object shape",()=>{
 const actual={matched:true,matches:[{city:"Pune",state:"Maharashtra",evidence:"source_text_exact_city"}]};
 const result=assessHumanReview({...fixture,prospect:{...fixture.prospect,location_evidence:actual},now:Date.parse("2026-12-18T10:00:00Z")});
 assert.equal(result.checks.locality_evidence_present,true);
 assert.equal(result.warnings.includes("locality_evidence_present"),false);
});
test("B2B-only service categories and mismatched target localities are rejected",()=>{
 const b2b=assessHumanReview({...fixture,business:{...fixture.business,business_type:"Digital Marketing Agency"},now:Date.parse("2026-12-18T10:00:00Z")});
 assert.ok(b2b.warnings.includes("category_context_present"));
 const remote=assessHumanReview({...fixture,business:{...fixture.business,location:"Mumbai, Maharashtra"},now:Date.parse("2026-12-18T10:00:00Z")});
 assert.ok(remote.warnings.includes("locality_evidence_present"));
});
test("India-wide target areas accept verified city evidence while stale contact verification is blocked",()=>{
 const india=assessHumanReview({...fixture,business:{...fixture.business,location:"India"},now:Date.parse("2026-12-18T10:00:00Z")});
 assert.equal(india.checks.locality_evidence_present,true);
 const stale=assessHumanReview({...fixture,prospect:{...fixture.prospect,contact_verified_at:"2026-08-01T10:00:00Z"},now:Date.parse("2026-12-18T10:00:00Z")});
 assert.ok(stale.warnings.includes("contact_owner_verified"));
});

test("state-only evidence cannot satisfy a city-level target",()=>{
 const stateOnly={matched:true,matches:[{city:"Maharashtra",state:"India",evidence:"state_mention_only"}]};
 const result=assessHumanReview({...fixture,prospect:{...fixture.prospect,location_evidence:stateOnly},now:Date.parse("2026-12-18T10:00:00Z")});
 assert.ok(result.warnings.includes("locality_evidence_present"));
});

test("state-only target requires a matching state field and a city-bearing evidence record",()=>{
 const stateTarget={...fixture,business:{...fixture.business,location:"Maharashtra"}};
 const matching=assessHumanReview({...stateTarget,now:Date.parse("2026-12-18T10:00:00Z")});
 assert.equal(matching.checks.locality_evidence_present,true);
 const wrongState={...fixture.prospect,location_evidence:{matched:true,matches:[{city:"Pune",state:"Gujarat",evidence:"city_mention"}]}};
 const rejected=assessHumanReview({...stateTarget,prospect:wrongState,now:Date.parse("2026-12-18T10:00:00Z")});
 assert.ok(rejected.warnings.includes("locality_evidence_present"));
});

test("city-level targets use exact city evidence and reject partial city-name matches",()=>{
 const partial={...fixture.prospect,location_evidence:{matched:true,matches:[{city:"Pune Camp",state:"Maharashtra",evidence:"weak_partial_match"}]}};
 const result=assessHumanReview({...fixture,prospect:partial,now:Date.parse("2026-12-18T10:00:00Z")});
 assert.ok(result.warnings.includes("locality_evidence_present"));
});
test("undated, stale, non-explicit and missing-locality evidence fails closed",()=>{
 const bad={...fixture,signal:{...fixture.signal,signal_date:null,intent_type:"question"},prospect:{...fixture.prospect,location_evidence:{matched:false,matches:[]},contact_verified_at:null}};
 const result=assessHumanReview({...bad,now:Date.parse("2026-12-18T10:00:00Z")});
 assert.equal(result.recommendation,"needs_human_verification");
 for(const reason of ["source_date_fresh","explicit_buyer_intent","locality_evidence_present","contact_owner_verified"]) assert.ok(result.warnings.includes(reason));
});
test("approved human review requires fresh checks, intent, source review, consent, channel and HTTPS evidence",()=>{
 const assessment=assessHumanReview({...fixture,now:Date.parse("2026-12-18T10:00:00Z")});
 const result=validateHumanReviewSubmission({
  decision:"approved_for_manual_crm_review",idempotencyKey:"8c16f7bb-16b3-4d0d-a7f9-78c8c5fbd8a1",
  reasonCode:"owner_confirmed_buyer",assessment,buyerIntentConfirmed:true,sourceEvidenceReviewed:true,
  consentGranted:true,consentPurpose:"buyer_enquiry_follow_up",consentChannel:"phone",
  contactEvidenceUrl:"https://evidence.example/contact",consentEvidenceUrl:"https://evidence.example/consent"
 });
 assert.equal(result.valid,true);
 assert.equal(result.createsCrmLead,false);
 assert.equal(result.sendsOutreach,false);
});
test("missing consent or invalid links block approval while rejection remains available",()=>{
 const assessment=assessHumanReview({...fixture,now:Date.parse("2026-12-18T10:00:00Z")});
 const common={decision:"approved_for_manual_crm_review",idempotencyKey:"8c16f7bb-16b3-4d0d-a7f9-78c8c5fbd8a1",reasonCode:"reviewed",assessment,buyerIntentConfirmed:true,sourceEvidenceReviewed:true,consentGranted:false,consentPurpose:"buyer_enquiry_follow_up",consentChannel:"phone",contactEvidenceUrl:"https://evidence.example/contact",consentEvidenceUrl:""};
 assert.ok(validateHumanReviewSubmission(common).reasons.includes("explicit_consent_not_granted"));
 assert.ok(validateHumanReviewSubmission({...common,decision:"rejected"}).valid);
});
test("endpoint verifies authenticated owner and writes only append-only review events",()=>{
 assert.match(edge,/auth\.getUser\(token\)/);
 assert.match(edge,/business\.owner_user_id!==user\.id/);
 assert.match(edge,/leadpilot_prospect_review_events/);
 assert.doesNotMatch(edge,/from\(["']leads["']\)\.(insert|upsert)/);
 assert.doesNotMatch(edge,/fetch\(["']https?:/);
});
test("review ledger is tenant-readable, service-role-written and append-only",()=>{
 assert.match(migration,/enable row level security/i);
 assert.match(migration,/leadpilot_review_events_owner_read/i);
 assert.match(migration,/before update or delete/i);
 assert.match(migration,/unique \(business_id,idempotency_key\)/i);
 assert.match(migration,/does not create a lead or authorize outreach/i);
});
test("dashboard invokes the Human Intelligence endpoint for each active research candidate",()=>{
 assert.match(html,/Review with Human Intelligence/);
 assert.match(html,/functions\.invoke\('human-intelligence-agent'/);
 assert.match(html,/No CRM lead was created and no outreach was sent/);
});


test("Quora question paths are allowed but profile, topic and directory paths are rejected",()=>{
 assert.equal(isApprovedPublicPostUrl("https://www.quora.com/What-is-a-good-sofa-for-a-small-flat"),true);
 assert.equal(isApprovedPublicPostUrl("https://www.quora.com/profile/Example-User"),false);
 assert.equal(isApprovedPublicPostUrl("https://www.quora.com/topic/Furniture"),false);
 assert.equal(isApprovedPublicPostUrl("https://www.quora.com.evil.example/profile/Example-User"),false);
});

test("Human Intelligence exposes an explainable evidence confidence and per-check review trace",()=>{
 const result=assessHumanReview({...fixture,now:Date.parse("2026-12-18T10:00:00Z")});
 assert.equal(result.evidenceScore,result.evidenceTotal);
 assert.equal(result.evidenceConfidence,100);
 assert.equal(result.reviewTrace.length,result.evidenceTotal);
 assert.ok(result.reviewTrace.every(item=>item.passed===true&&item.check&&item.weight>0));
 const blocked=assessHumanReview({...fixture,signal:{...fixture.signal,intent_type:"research"},now:Date.parse("2026-12-18T10:00:00Z")});
 assert.ok(blocked.evidenceConfidence<100);
 assert.ok(blocked.reviewTrace.some(item=>item.check==="explicit_buyer_intent"&&!item.passed));
});

test("Human Intelligence review buttons bind after dynamic prospect rendering",()=>{
 const renderStart=html.indexOf("function renderProspects(){");
 const handler=html.indexOf("$('prospectRows').querySelectorAll('[data-humanreview]')");
 const renderEnd=html.indexOf("$('refreshProspects').onclick=loadProspects",renderStart);
 assert.ok(renderStart>=0&&handler>renderStart&&renderEnd>handler,"review click handler must be registered inside the dynamic render function");
});

test("Human Intelligence blocks timestamp-only contact verification without method and evidence note",()=>{
 const timestampOnly=assessHumanReview({...fixture,prospect:{...fixture.prospect,contact_verification_method:null,contact_verification_note:null},now:Date.parse("2026-12-18T10:00:00Z")});
 assert.ok(timestampOnly.warnings.includes("contact_owner_verified"));
 const missingStatus=assessHumanReview({...fixture,prospect:{...fixture.prospect,status:"needs_contact_verification"},now:Date.parse("2026-12-18T10:00:00Z")});
 assert.ok(missingStatus.warnings.includes("contact_owner_verified"));
});

test("Human Intelligence UI displays the numeric evidence confidence and weighted per-check trace",()=>{
 assert.match(html,/Evidence confidence: '\+confidence\+'%/);
 assert.match(html,/Array\.isArray\(a\.reviewTrace\)/);
 assert.match(html,/Number\(x\.weight\|\|0\)\+'%'/);
});

test("Human Intelligence source evidence accepts only approved public customer posts",()=>{
 assert.equal(isApprovedPublicPostUrl("https://x.com/customer/status/1234567890"),true);
 assert.equal(isApprovedPublicPostUrl("https://bsky.app/profile/customer.bsky.social/post/abc123"),true);
 assert.equal(isApprovedPublicPostUrl("https://linkedin.com/posts/customer-activity-123"),true);
 assert.equal(isApprovedPublicPostUrl("https://www.quora.com/What-is-a-good-sofa-for-a-small-flat"),true);
 for(const url of ["https://x.com/customer","https://linkedin.com/in/customer","https://99acres.com/property/example","https://www.quora.com/profile/example","http://x.com/customer/status/1234567890","https://x.com.evil.example/customer/status/1234567890"]) assert.equal(isApprovedPublicPostUrl(url),false,url);
});
