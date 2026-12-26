import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const intake=readFileSync(new URL("../../supabase/functions/buyer-privacy-withdrawal/index.ts",import.meta.url),"utf8");
const operator=readFileSync(new URL("../../supabase/functions/buyer-privacy-operator/index.ts",import.meta.url),"utf8");
const worker=readFileSync(new URL("../../supabase/functions/buyer-privacy-revocation-worker/index.ts",import.meta.url),"utf8");
const migration=readFileSync(new URL("../../supabase/migrations/20261224120000_buyer_privacy_withdrawal_workflow.sql",import.meta.url),"utf8");
const portal=readFileSync(new URL("../../privacy-withdrawal.html",import.meta.url),"utf8");
const buyerForm=readFileSync(new URL("../../buyer-request.html",import.meta.url),"utf8");
const buyerEndpoint=readFileSync(new URL("../../supabase/functions/buyer-request/index.ts",import.meta.url),"utf8");

test("public withdrawal intake derives destination only from previously verified request contact",()=>{
 assert.match(intake,/contact_verified_at,contact_verified_channel,contact_verified_hash/);
 assert.match(intake,/normalizeContact\(channel,\{phone:data\.phone,email:data\.email\}\)/);
 assert.match(intake,/create_urbanleads_buyer_withdrawal_challenge/);
 assert.doesNotMatch(intake,/input\.phone|input\.email/);
});
test("withdrawal intake verifies HMAC challenge and does not revoke directly",()=>{
 assert.match(intake,/urbanleads-buyer-withdrawal-v1/);
 assert.match(intake,/verify_urbanleads_buyer_withdrawal_challenge/);
 assert.match(intake,/bind_urbanleads_buyer_withdrawal_proof/);
 assert.doesNotMatch(intake,/revoke_urbanleads_buyer_request_consent|apply_urbanleads_buyer_withdrawal_approval/);
});
test("operator approval derives actor from authenticated allowlisted user",()=>{
 assert.match(operator,/db\.auth\.getUser\(token\)/);
 assert.match(operator,/URBANLEADS_PRIVACY_OPERATOR_IDS/);
 assert.match(operator,/p_operator_id:operator\.id/);
 assert.doesNotMatch(operator,/p_operator_id:.*body|operator_id:.*input/);
 assert.match(operator,/BUYER_PRIVACY_WORKER_SECRET/);
});
test("revocation worker requires service-role bearer and private secret",()=>{
 assert.match(worker,/SUPABASE_SERVICE_ROLE_KEY/);
 assert.match(worker,/x-urbanleads-worker-secret/);
 assert.match(worker,/apply_urbanleads_buyer_withdrawal_approval/);
});
test("revocation and approval RPCs are service-role-only and matcher excludes revoked requests",()=>{
 assert.match(migration,/REVOKE ALL ON FUNCTION public\.revoke_urbanleads_buyer_request_consent[\s\S]*?FROM PUBLIC,anon,authenticated/);
 assert.match(migration,/GRANT EXECUTE ON FUNCTION public\.revoke_urbanleads_buyer_request_consent[\s\S]*?TO service_role/);
 assert.match(migration,/GRANT EXECUTE ON FUNCTION public\.apply_urbanleads_buyer_withdrawal_approval[\s\S]*?TO service_role/);
 assert.match(migration,/r\.consent_text IS NOT NULL AND r\.consent_revoked_at IS NULL/);
 assert.match(migration,/FROM public\.urbanleads_buyer_requests WHERE id=p_request_id FOR UPDATE/);
 assert.match(migration,/verified_at IS NOT NULL AND proof_hash IS NOT NULL[\s\S]*?expires_at>now\(\) AND consumed_at IS NULL/);\n assert.doesNotMatch(migration,/proof_expires_at>now\(\) AND expires_at>now\(\)/);
 assert.match(migration,/code_hash=p_candidate_hash AND consumed_at IS NULL/);
 assert.match(migration,/prevent_urbanleads_revocation_audit_mutation/);
});

test("buyer can open withdrawal page using returned request reference without entering a new contact",()=>{
 assert.match(buyerForm,/privacy-withdrawal\.html/);
 assert.match(buyerEndpoint,/request_id: result\.data\?\.request_id/);
 assert.match(portal,/functions\/v1\/buyer-privacy-withdrawal/);
 assert.match(portal,/request_id:requestId/);
 assert.doesNotMatch(portal,/type="tel"|type="email"|id="phone"|id="email"/);
 assert.match(portal,/previously verified contact/);
});

test("withdrawal intake never claims a completed revocation after delivery or database failure",()=>{
 const unavailable="Privacy verification is temporarily unavailable. No withdrawal action was taken.";
 assert.ok(intake.includes(unavailable));
 assert.ok(intake.includes("if(error)return respond(req,503"));
 assert.ok(intake.includes("catch{"));
 assert.doesNotMatch(intake,/revoked:\\s*true/);
});

test("operator reports approval as pending unless the private worker confirms revocation",()=>{
 assert.match(operator,/approval_pending:true/);
 assert.match(operator,/if\(!workerResponse\.ok\|\|workerResult\?\.success!==true\)/);
 assert.match(operator,/return respond\(req,200,\{success:true,revoked:true/);
 assert.match(worker,/if\(error\|\|data\?\.success!==true\)return respond\(409/);
 assert.doesNotMatch(operator,/return respond\(req,200,\{success:true,revoked:true[\s\S]{0,300}workerResponse\.ok/);
});

test("withdrawal challenge and approval responses do not log contact or verification secrets",()=>{
 assert.doesNotMatch(intake,/console\.(?:log|error|warn)/);
 assert.doesNotMatch(operator,/console\.(?:log|error|warn)/);
 assert.doesNotMatch(worker,/console\.(?:log|error|warn)/);
 assert.match(intake,/Cache-Control":"no-store"/);
});

test("undelivered withdrawal challenge is deleted so provider outages do not consume retry quota",()=>{
 assert.match(intake,/catch\{\s*await db\.from\("urbanleads_buyer_request_withdrawal_challenges"\)\.delete\(\)\.eq\("id",id\)/);
});

test("verified withdrawal remains reviewable after short-lived browser proof expires",()=>{
 const approval=migration.slice(migration.indexOf("CREATE OR REPLACE FUNCTION public.approve_urbanleads_buyer_withdrawal"),migration.indexOf("CREATE OR REPLACE FUNCTION public.revoke_urbanleads_buyer_request_consent"));
 assert.match(approval,/verified_at IS NOT NULL AND proof_hash IS NOT NULL/);
 assert.match(approval,/expires_at>now\(\) AND consumed_at IS NULL/);
 assert.doesNotMatch(approval,/proof_expires_at>now\(\)/);
});
