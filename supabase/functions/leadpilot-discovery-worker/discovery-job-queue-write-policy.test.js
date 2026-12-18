import test from "node:test";
import assert from "node:assert/strict";
import { verifyDiscoveryJobQueueWrite } from "./discovery-job-queue-write-policy.js";

test("accepts an updated row in the expected state", () => {
  assert.deepEqual(verifyDiscoveryJobQueueWrite({data:{id:"job-1",status:"completed"},error:null},"completed"),{ok:true,reason:null});
});
test("detects a silent zero-row update", () => {
  assert.deepEqual(verifyDiscoveryJobQueueWrite({data:null,error:null},"completed"),{ok:false,reason:"updated_row_not_returned"});
});
test("detects a returned status mismatch", () => {
  assert.deepEqual(verifyDiscoveryJobQueueWrite({data:{id:"job-1",status:"running"},error:null},"completed"),{ok:false,reason:"updated_status_mismatch"});
});
test("detects database update errors", () => {
  assert.deepEqual(verifyDiscoveryJobQueueWrite({data:null,error:{message:"db failure"}},"failed"),{ok:false,reason:"database_update_error"});
});
