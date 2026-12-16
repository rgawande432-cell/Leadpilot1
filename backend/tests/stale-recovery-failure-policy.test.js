import test from "node:test";
import assert from "node:assert/strict";
import { buildStaleRecoveryFailure } from "../../supabase/functions/leadpilot-discovery-worker/stale-recovery-failure-policy.js";

test("identifies PostgreSQL undefined function", () => assert.equal(buildStaleRecoveryFailure({ code: "42883" }).code, "STALE_RECOVERY_RPC_UNAVAILABLE"));
test("identifies PostgREST missing RPC cache entry", () => assert.equal(buildStaleRecoveryFailure({ code: "PGRST202" }).code, "STALE_RECOVERY_RPC_UNAVAILABLE"));
test("identifies missing function by safe message pattern", () => assert.equal(buildStaleRecoveryFailure({ message: "function public.recover_stale() does not exist" }).code, "STALE_RECOVERY_RPC_UNAVAILABLE"));
test("identifies could not find function message", () => assert.equal(buildStaleRecoveryFailure({ message: "Could not find the function in schema cache" }).code, "STALE_RECOVERY_RPC_UNAVAILABLE"));
test("marks missing RPC non-retryable", () => assert.equal(buildStaleRecoveryFailure({ code: "42883" }).retryable, false));
test("identifies permission denial", () => assert.equal(buildStaleRecoveryFailure({ code: "42501" }).code, "STALE_RECOVERY_PERMISSION_DENIED"));
test("marks permission denial non-retryable", () => assert.equal(buildStaleRecoveryFailure({ code: "42501" }).retryable, false));
test("unknown database error gets generic failure", () => assert.equal(buildStaleRecoveryFailure({ code: "XX000" }).code, "STALE_RECOVERY_FAILED"));
test("unknown error remains retryable for transient investigation", () => assert.equal(buildStaleRecoveryFailure({ code: "08006" }).retryable, true));
test("network-like error gets generic failure", () => assert.equal(buildStaleRecoveryFailure(new Error("socket closed")).code, "STALE_RECOVERY_FAILED"));
test("null input fails safely", () => assert.deepEqual(buildStaleRecoveryFailure(null), { error: "Stale discovery recovery failed", code: "STALE_RECOVERY_FAILED", retryable: true }));
test("undefined input fails safely", () => assert.equal(buildStaleRecoveryFailure(undefined).retryable, true));
test("string input fails safely", () => assert.equal(buildStaleRecoveryFailure("42883").code, "STALE_RECOVERY_FAILED"));
test("array input fails safely", () => assert.equal(buildStaleRecoveryFailure([{ code: "42883" }]).code, "STALE_RECOVERY_FAILED"));
test("does not expose database message", () => {
  const result = buildStaleRecoveryFailure({ code: "XX000", message: "private schema and customer@example.com" });
  assert.equal(JSON.stringify(result).includes("customer@example.com"), false);
});
test("does not expose details", () => {
  const result = buildStaleRecoveryFailure({ code: "XX000", details: "secret", hint: "private hint" });
  assert.deepEqual(Object.keys(result).sort(), ["code", "error", "retryable"]);
});
test("does not expose arbitrary database properties", () => {
  const result = buildStaleRecoveryFailure({ code: "XX000", table: "private_table", constraint: "secret" });
  assert.deepEqual(Object.keys(result).sort(), ["code", "error", "retryable"]);
});
test("does not classify unrelated message as missing RPC", () => assert.equal(buildStaleRecoveryFailure({ code: "XX000", message: "permission denied reading a row" }).code, "STALE_RECOVERY_FAILED"));
test("does not classify malformed SQLSTATE as missing RPC", () => assert.equal(buildStaleRecoveryFailure({ code: "4288" }).code, "STALE_RECOVERY_FAILED"));
test("does not classify permission text as permission SQLSTATE", () => assert.equal(buildStaleRecoveryFailure({ code: "XX000", message: "permission denied" }).code, "STALE_RECOVERY_FAILED"));
test("missing RPC response has stable public message", () => assert.equal(buildStaleRecoveryFailure({ code: "42883" }).error, "Worker dependency unavailable"));
test("permission response has stable public message", () => assert.equal(buildStaleRecoveryFailure({ code: "42501" }).error, "Worker dependency permission is not configured"));
test("generic response has stable public message", () => assert.equal(buildStaleRecoveryFailure({ code: "XX000" }).error, "Stale discovery recovery failed"));
test("does not mutate input", () => {
  const input = { code: "42883", message: "function missing" };
  const before = JSON.stringify(input);
  buildStaleRecoveryFailure(input);
  assert.equal(JSON.stringify(input), before);
});
test("output contains no stack or raw message field", () => {
  const result = buildStaleRecoveryFailure({ code: "XX000", message: "raw", stack: "trace" });
  assert.equal("message" in result, false);
  assert.equal("stack" in result, false);
});
test("does not return database error code verbatim", () => {
  const result = buildStaleRecoveryFailure({ code: "CUSTOM_SECRET_CODE" });
  assert.equal(result.code, "STALE_RECOVERY_FAILED");
});
test("case-insensitive missing function message is recognized", () => assert.equal(buildStaleRecoveryFailure({ message: "COULD NOT FIND THE FUNCTION" }).code, "STALE_RECOVERY_RPC_UNAVAILABLE"));
test("bounds output to a tiny fixed schema", () => {
  const result = buildStaleRecoveryFailure({ code: "42883", message: "x".repeat(10000) });
  assert.ok(JSON.stringify(result).length < 200);
});
