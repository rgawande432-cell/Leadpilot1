import test from "node:test";
import assert from "node:assert/strict";
import { summarizePersistenceFailure, buildPersistenceFailureDiagnostics } from "../../supabase/functions/leadpilot-discovery-worker/persistence-diagnostics-policy.js";

test("successful or absent writes produce no diagnostic", () => {
  assert.equal(summarizePersistenceFailure("job_completion", {error:null}), null);
  assert.equal(summarizePersistenceFailure("run_completion", null), null);
});
test("allow-lists stage, code and HTTP status", () => {
  assert.deepEqual(summarizePersistenceFailure("run_completion",{error:{code:"23505",status:503,message:"private"}}),{stage:"run_completion",code:"23505",status:503});
});
test("sanitizes unsafe and long database codes", () => {
  assert.equal(summarizePersistenceFailure("job_completion",{error:{code:"secret value"}}).code,"DATABASE_WRITE_FAILED");
  assert.equal(summarizePersistenceFailure("job_completion",{error:{code:"A".repeat(33)}}).code,"DATABASE_WRITE_FAILED");
});
test("rejects unknown stages and invalid status", () => {
  assert.equal(summarizePersistenceFailure("unknown",{error:{code:"XX000"}}),null);
  assert.equal(summarizePersistenceFailure("job_completion",{error:{code:"XX000",status:200}}).status,null);
  assert.equal(summarizePersistenceFailure("__proto__",{error:{code:"XX000"}}),null);
});
test("never leaks raw error properties", () => {
  const value=summarizePersistenceFailure("job_completion",{error:{code:"XX000",message:"private email",detail:"secret",hint:"secret"}});
  assert.deepEqual(Object.keys(value).sort(),["code","stage","status"]);
  assert.equal(JSON.stringify(value).includes("private"),false);
});
test("deduplicates and bounds diagnostics to five", () => {
  const stages=["run_completion","run_failure_mark","job_completion","job_retry_schedule"];
  const entries=Array.from({length:20},(_,i)=>({stage:stages[i%4],error:{code:"E"+i}}));
  entries.push({stage:"job_completion",error:{code:"E1"}});
  const result=buildPersistenceFailureDiagnostics(entries);
  assert.ok(result.length<=5);
  assert.equal(buildPersistenceFailureDiagnostics([entries[0],entries[0]]).length,1);
});
test("skips malformed input and preserves ordering without mutation", () => {
  const entries=[null,[],{stage:"run_completion",error:{code:"A1"}},{stage:"job_completion",error:{code:"B2"}}];
  const before=JSON.stringify(entries);
  assert.deepEqual(buildPersistenceFailureDiagnostics(entries).map(x=>x.code),["A1","B2"]);
  assert.equal(JSON.stringify(entries),before);
});
test("handles primitive error values safely", () => {
  assert.equal(summarizePersistenceFailure("job_retry_schedule",{error:"failed"}).code,"DATABASE_WRITE_FAILED");
});
