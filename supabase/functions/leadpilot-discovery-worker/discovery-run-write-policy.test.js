import test from "node:test";
import assert from "node:assert/strict";
import { verifyDiscoveryRunWrite } from "./discovery-run-write-policy.js";

test("accepts a run update in the expected state", () => {
  assert.deepEqual(verifyDiscoveryRunWrite({data:{id:"run-1",status:"completed"},error:null},"completed"),{ok:true,reason:null});
});
test("detects a silent zero-row run update", () => {
  assert.deepEqual(verifyDiscoveryRunWrite({data:null,error:null},"completed"),{ok:false,reason:"updated_row_not_returned"});
});
test("detects a run status mismatch", () => {
  assert.deepEqual(verifyDiscoveryRunWrite({data:{id:"run-1",status:"running"},error:null},"completed"),{ok:false,reason:"updated_status_mismatch"});
});
test("detects run update database errors", () => {
  assert.deepEqual(verifyDiscoveryRunWrite({data:null,error:{message:"db failure"}},"failed"),{ok:false,reason:"database_update_error"});
});
