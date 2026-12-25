import test from "node:test";
import assert from "node:assert/strict";
import { classifySafeFailure, safeFailureSummary } from "./safe-failure-summary-policy.js";

test("classifies provider failures without returning source text", () => {
  assert.equal(classifySafeFailure("HTTP 429 rate limit for https://private.example?token=secret"), "rate_limited");
  assert.equal(classifySafeFailure("request timed out for buyer +919876543210"), "timeout");
  assert.equal(classifySafeFailure("connection reset by peer"), "network");
  assert.equal(classifySafeFailure("HTTP 403 forbidden"), "auth_or_access");
});

test("uses a bounded category for unknown failures", () => {
  assert.equal(classifySafeFailure("private exception with email buyer@example.com"), "provider_or_worker_error");
  assert.equal(classifySafeFailure(""), "unknown");
});

test("failure summary allowlists stages and never includes raw details", () => {
  const result = safeFailureSummary("HTTP 500 token=secret buyer +919876543210", "worker");
  assert.equal(result, "worker:provider_or_worker_error");
  assert.doesNotMatch(result, /secret|9876543210|HTTP|token/);
  assert.equal(safeFailureSummary("connection reset", "attacker supplied stage"), "unknown:network");
});
