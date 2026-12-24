import test from "node:test";
import assert from "node:assert/strict";
import { persistSourceHealth } from "./source-health-write-policy.js";

function fakeAdmin({old={consecutive_failures:2,last_success_at:"2026-12-01T00:00:00.000Z"},readError=null,writeError=null}={}) {
  const state={payload:null,options:null};
  const admin={from(table){
    assert.equal(table,"ai_discovery_source_health");
    return {
      select(columns){assert.equal(columns,"consecutive_failures,last_success_at");return this;},
      eq(){return this;},
      async maybeSingle(){return {data:old,error:readError};},
      async upsert(payload,options){state.payload=payload;state.options=options;return {error:writeError};}
    };
  }};
  return {admin,state};
}

test("preserves last success while incrementing consecutive failures", async()=>{
 const {admin,state}=fakeAdmin();
 const out=await persistSourceHealth(admin,"biz-1","searxng_self_hosted","failed","HTTP 503","2026-12-24T00:00:00.000Z");
 assert.equal(out.last_success_at,"2026-12-01T00:00:00.000Z");
 assert.equal(out.consecutive_failures,3);
 assert.equal(state.options.onConflict,"business_id,source_key");
});

test("successful checks reset failure count and update last success",async()=>{
 const {admin}=fakeAdmin();
 const out=await persistSourceHealth(admin,"biz-1","searxng_self_hosted","healthy","ok","2026-12-24T00:00:00.000Z");
 assert.equal(out.last_success_at,"2026-12-24T00:00:00.000Z");
 assert.equal(out.consecutive_failures,0);
});

test("source health read errors are not swallowed",async()=>{
 const {admin}=fakeAdmin({readError:{message:"private database detail"}});
 await assert.rejects(()=>persistSourceHealth(admin,"biz-1","searxng_self_hosted","failed","error"),/source_health_read_failed/);
});

test("source health write errors are not swallowed or copied into public errors",async()=>{
 const {admin}=fakeAdmin({writeError:{message:"secret token and database host"}});
 await assert.rejects(()=>persistSourceHealth(admin,"biz-1","searxng_self_hosted","failed","error"),/source_health_write_failed/);
});
