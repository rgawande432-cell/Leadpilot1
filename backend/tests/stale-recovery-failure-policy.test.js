import test from "node:test";
import assert from "node:assert/strict";
import { buildStaleRecoveryFailure } from "../../supabase/functions/leadpilot-discovery-worker/stale-recovery-failure-policy.js";

test("classifies undefined PostgreSQL function",()=>assert.equal(buildStaleRecoveryFailure({code:"42883"}).code,"STALE_RECOVERY_RPC_UNAVAILABLE"));
test("classifies missing PostgREST RPC",()=>assert.equal(buildStaleRecoveryFailure({code:"PGRST202"}).code,"STALE_RECOVERY_RPC_UNAVAILABLE"));
test("classifies missing function message",()=>assert.equal(buildStaleRecoveryFailure({message:"Could not find the function in schema cache"}).code,"STALE_RECOVERY_RPC_UNAVAILABLE"));
test("missing RPC is non-retryable",()=>assert.equal(buildStaleRecoveryFailure({code:"42883"}).retryable,false));
test("classifies permission denial",()=>assert.equal(buildStaleRecoveryFailure({code:"42501"}).code,"STALE_RECOVERY_PERMISSION_DENIED"));
test("permission denial is non-retryable",()=>assert.equal(buildStaleRecoveryFailure({code:"42501"}).retryable,false));
test("unknown database errors use generic retryable response",()=>assert.deepEqual(buildStaleRecoveryFailure({code:"XX000"}),{error:"Stale discovery recovery failed",code:"STALE_RECOVERY_FAILED",retryable:true}));
test("network errors remain generic",()=>assert.equal(buildStaleRecoveryFailure(new Error("socket closed")).code,"STALE_RECOVERY_FAILED"));
test("null input fails safely",()=>assert.equal(buildStaleRecoveryFailure(null).retryable,true));
test("string input is not treated as a database error object",()=>assert.equal(buildStaleRecoveryFailure("42883").code,"STALE_RECOVERY_FAILED"));
test("array input is rejected",()=>assert.equal(buildStaleRecoveryFailure([{code:"42883"}]).code,"STALE_RECOVERY_FAILED"));
test("does not expose database messages or private values",()=>{const r=buildStaleRecoveryFailure({code:"XX000",message:"private customer@example.com"});assert.equal(JSON.stringify(r).includes("customer@example.com"),false);});
test("does not expose details, hints or arbitrary properties",()=>{const r=buildStaleRecoveryFailure({code:"XX000",details:"secret",hint:"private",table:"users"});assert.deepEqual(Object.keys(r).sort(),["code","error","retryable"]);});
test("does not classify unrelated permission text",()=>assert.equal(buildStaleRecoveryFailure({code:"XX000",message:"permission denied"}).code,"STALE_RECOVERY_FAILED"));
test("does not mutate its input",()=>{const x={code:"42883",message:"missing"};const before=JSON.stringify(x);buildStaleRecoveryFailure(x);assert.equal(JSON.stringify(x),before);});
