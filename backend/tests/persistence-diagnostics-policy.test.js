import test from "node:test";
import assert from "node:assert/strict";
import {
  summarizePersistenceFailure,
  buildPersistenceFailureDiagnostics,
} from "../../supabase/functions/leadpilot-discovery-worker/persistence-diagnostics-policy.js";

test("returns null when Supabase write succeeds", () => assert.equal(summarizePersistenceFailure("job_completion", { error: null }), null));
test("returns null when result is missing", () => assert.equal(summarizePersistenceFailure("job_completion", null), null));
test("returns null for a result without an error", () => assert.equal(summarizePersistenceFailure("run_completion", {}), null));
test("reports an allow-listed stage and database code", () => {
  assert.deepEqual(summarizePersistenceFailure("run_completion", { error: { code: "23505" } }), { stage: "run_completion", code: "23505", status: null });
});
test("preserves valid HTTP status", () => {
  assert.deepEqual(summarizePersistenceFailure("job_completion", { error: { code: "XX000", status: 503 } }), { stage: "job_completion", code: "XX000", status: 503 });
});
test("omits status outside HTTP error range", () => {
  assert.equal(summarizePersistenceFailure("job_completion", { error: { code: "XX000", status: 200 } }).status, null);
});
test("omits non-integer status", () => {
  assert.equal(summarizePersistenceFailure("job_completion", { error: { code: "XX000", status: "503" } }).status, null);
});
test("replaces unsafe database codes", () => {
  assert.equal(summarizePersistenceFailure("job_completion", { error: { code: "bad code; secret" } }).code, "DATABASE_WRITE_FAILED");
});
test("replaces excessively long codes", () => {
  assert.equal(summarizePersistenceFailure("job_completion", { error: { code: "A".repeat(33) } }).code, "DATABASE_WRITE_FAILED");
});
test("does not expose database error messages", () => {
  const result = summarizePersistenceFailure("job_completion", { error: { code: "XX000", message: "private customer email leaked" } });
  assert.equal(JSON.stringify(result).includes("private"), false);
  assert.equal("message" in result, false);
});
test("rejects unknown stages", () => assert.equal(summarizePersistenceFailure("unknown_stage", { error: { code: "XX000" } }), null));
test("rejects prototype-like stages", () => assert.equal(summarizePersistenceFailure("__proto__", { error: { code: "XX000" } }), null));
test("accepts run failure mark stage", () => assert.equal(summarizePersistenceFailure("run_failure_mark", { error: { code: "XX000" } }).stage, "run_failure_mark"));
test("accepts job retry schedule stage", () => assert.equal(summarizePersistenceFailure("job_retry_schedule", { error: { code: "XX000" } }).stage, "job_retry_schedule"));
test("returns empty diagnostics for non-array input", () => assert.deepEqual(buildPersistenceFailureDiagnostics(null), []));
test("returns empty diagnostics for empty input", () => assert.deepEqual(buildPersistenceFailureDiagnostics([]), []));
test("skips malformed entries", () => assert.deepEqual(buildPersistenceFailureDiagnostics([null, [], "bad"]), []));
test("deduplicates identical stage and code pairs", () => {
  const result = buildPersistenceFailureDiagnostics([
    { stage: "job_completion", error: { code: "XX000" } },
    { stage: "job_completion", error: { code: "XX000" } },
  ]);
  assert.equal(result.length, 1);
});
test("retains distinct stages for the same database code", () => {
  const result = buildPersistenceFailureDiagnostics([
    { stage: "run_completion", error: { code: "XX000" } },
    { stage: "job_completion", error: { code: "XX000" } },
  ]);
  assert.deepEqual(result.map(x => x.stage), ["run_completion", "job_completion"]);
});
test("caps diagnostics at five entries", () => {
  const stages = ["run_completion", "run_failure_mark", "job_completion", "job_retry_schedule"];
  const entries = Array.from({ length: 10 }, (_, i) => ({ stage: stages[i % stages.length], error: { code: "E" + i } }));
  assert.ok(buildPersistenceFailureDiagnostics(entries).length <= 5);
});
test("never mutates the input entries", () => {
  const entries = [{ stage: "job_completion", error: { code: "XX000" } }];
  const before = JSON.stringify(entries);
  buildPersistenceFailureDiagnostics(entries);
  assert.equal(JSON.stringify(entries), before);
});
test("handles primitive error values without throwing", () => {
  assert.doesNotThrow(() => summarizePersistenceFailure("job_completion", { error: "failed" }));
  assert.equal(summarizePersistenceFailure("job_completion", { error: "failed" }).code, "DATABASE_WRITE_FAILED");
});
test("handles arrays as invalid result containers", () => assert.equal(summarizePersistenceFailure("job_completion", { error: [] }).code, "DATABASE_WRITE_FAILED"));
test("does not include arbitrary error properties", () => {
  const result = summarizePersistenceFailure("job_completion", { error: { code: "XX000", detail: "sensitive", hint: "private" } });
  assert.deepEqual(Object.keys(result).sort(), ["code", "stage", "status"]);
});
test("preserves deterministic ordering of first unique failures", () => {
  const entries = [
    { stage: "run_completion", error: { code: "A1" } },
    { stage: "job_completion", error: { code: "B2" } },
    { stage: "run_completion", error: { code: "A1" } },
    { stage: "job_retry_schedule", error: { code: "C3" } },
  ];
  assert.deepEqual(buildPersistenceFailureDiagnostics(entries).map(x => x.code), ["A1", "B2", "C3"]);
});
