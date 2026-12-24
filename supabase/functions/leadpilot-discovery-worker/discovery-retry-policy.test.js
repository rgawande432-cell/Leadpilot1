import test from "node:test";
import assert from "node:assert/strict";
import { evaluateDiscoveryRetry } from "./discovery-retry-policy.js";

const now = "2026-12-12T12:00:00.000Z";

test("schedules deterministic retry for transient network failures", () => {
  const a = evaluateDiscoveryRetry({ jobId: "job-1", attempts: 1, error: "fetch failed: connection reset", now });
  const b = evaluateDiscoveryRetry({ jobId: "job-1", attempts: 1, error: "fetch failed: connection reset", now });
  assert.equal(a.retry, true);
  assert.equal(a.retryAt, b.retryAt);
  assert.equal(a.createsCrmLead, false);
  assert.equal(a.sendsOutreach, false);
});

const cases = [
  ["timeout", { error: "request timed out" }, true],
  ["HTTP 408", { httpStatus: 408 }, true],
  ["HTTP 425", { httpStatus: 425 }, true],
  ["HTTP 429", { httpStatus: 429 }, true],
  ["HTTP 500", { httpStatus: 500 }, true],
  ["HTTP 502", { httpStatus: 502 }, true],
  ["HTTP 503", { httpStatus: 503 }, true],
  ["HTTP 504", { httpStatus: 504 }, true],
  ["network failure", { error: "network unavailable" }, true],
  ["socket reset", { error: "socket hang up" }, true],
  ["provider overload", { error: "provider overloaded, try again" }, true],
  ["explicit transient marker", { error: "temporary provider error", transient: true }, true],
  ["unauthorized", { httpStatus: 401, error: "unauthorized" }, false],
  ["forbidden", { httpStatus: 403 }, false],
  ["not found", { httpStatus: 404 }, false],
  ["invalid request", { httpStatus: 422 }, false],
  ["permanent marker", { error: "provider issue", permanent: true }, false],
  ["cancelled job", { error: "timeout", cancelled: true }, false],
  ["unknown failure", { error: "bad response shape" }, false],
  ["retry limit", { error: "timeout", attempts: 6 }, false],
  ["invalid attempt", { error: "timeout", attempts: 0 }, false],
  ["invalid clock", { error: "timeout", now: "not-a-date" }, false],
  ["missing reason", { attempts: 1 }, false],
];

for (const [name, patch, expected] of cases) {
  test("retry decision: " + name, () => {
    const result = evaluateDiscoveryRetry({ jobId: "job-case", attempts: 1, now, ...patch });
    assert.equal(result.retry, expected, result.reasons.join(","));
  });
}


const messageCases = [
  ["HTTP 401 in provider error", "SearXNG HTTP 401 unauthorized", false],
  ["HTTP 403 in provider error", "provider HTTP 403 forbidden", false],
  ["HTTP 404 in provider error", "endpoint HTTP 404 not found", false],
  ["HTTP 405 in provider error", "HTTP 405 unsupported method", false],
  ["HTTP 410 in provider error", "HTTP 410 resource gone", false],
  ["HTTP 422 in provider error", "HTTP 422 invalid request", false],
  ["invalid API key text", "invalid API key supplied", false],
  ["missing configuration text", "missing provider configuration", false],
  ["unsupported provider text", "unsupported provider response", false],
  ["HTTP 408 in provider error", "HTTP 408 request timeout", true],
  ["HTTP 425 in provider error", "HTTP 425 too early", true],
  ["HTTP 429 in provider error", "HTTP 429 rate limited", true],
  ["HTTP 500 in provider error", "HTTP 500 server error", true],
  ["HTTP 502 in provider error", "HTTP 502 bad gateway", true],
  ["HTTP 503 in provider error", "HTTP 503 service unavailable", true],
  ["HTTP 504 in provider error", "HTTP 504 gateway timeout", true],
  ["status digits inside larger number", "upstream returned 1500 records", false],
  ["unrelated digits", "job 4012 timed out", true],
  ["unauthorized phrase", "provider unauthorized", false],
  ["forbidden phrase", "request forbidden by provider", false],
];

for (const [name, error, expected] of messageCases) {
  test("retry message classification: " + name, () => {
    const result = evaluateDiscoveryRetry({ jobId: "message-case", attempts: 1, error, now });
    assert.equal(result.retry, expected, result.reasons.join(","));
  });
}

test("honors Retry-After seconds without exceeding maximum delay", () => {
  const result = evaluateDiscoveryRetry({ jobId: "rate", attempts: 1, httpStatus: 429, retryAfter: 120, now });
  assert.equal(result.retry, true);
  assert.ok(result.delayMs >= 120000);
  assert.ok(result.delayMs <= 6 * 60 * 60 * 1000);
});

test("accepts an HTTP-date Retry-After value", () => {
  const result = evaluateDiscoveryRetry({ jobId: "date", attempts: 1, httpStatus: 503, retryAfter: "Sat, 12 Dec 2026 12:10:00 GMT", now });
  assert.equal(result.retry, true);
  assert.ok(result.delayMs >= 600000);
});

test("caps exponential backoff and jitter", () => {
  const result = evaluateDiscoveryRetry({ jobId: "cap", attempts: 20, error: "timeout", now });
  assert.ok(result.delayMs <= 6 * 60 * 60 * 1000);
  assert.ok(result.delayMs > 0);
});

test("rejects negative and malformed Retry-After values without failing the retry", () => {
  for (const retryAfter of [-5, "not-a-date"]) {
    const result = evaluateDiscoveryRetry({ jobId: "bad-retry-after", attempts: 1, error: "timeout", retryAfter, now });
    assert.equal(result.retry, true);
  }
});

test("preserves stable job identity and business scope as invariants", () => {
  const result = evaluateDiscoveryRetry({ jobId: "job-scope", businessId: "biz-1", attempts: 1, error: "timeout", now });
  assert.equal(result.requiresSameJobId, true);
  assert.equal(result.preservesBusinessScope, true);
});


test("retries transient PostgreSQL connection and concurrency errors by code", () => {
  for (const errorCode of ["08006", "08000", "40001", "40P01", "55P03", "57014", "53300", "53400"]) {
    const result = evaluateDiscoveryRetry({ jobId: "db-transient", attempts: 1, error: "database request failed", errorCode, now });
    assert.equal(result.retry, true, errorCode + ": " + result.reasons.join(","));
  }
});

test("does not retry permanent or unknown database errors by code", () => {
  for (const errorCode of ["23505", "23503", "42501", "PGRST116", "XX000"]) {
    const result = evaluateDiscoveryRetry({ jobId: "db-permanent", attempts: 1, error: "database request failed", errorCode, now });
    assert.equal(result.retry, false, errorCode + ": " + result.reasons.join(","));
  }
});

test("keeps permanent missing business/configuration failures terminal", () => {
  const result = evaluateDiscoveryRetry({ jobId: "missing-config", attempts: 1, error: "active_discovery_config_not_found", permanent: true, now });
  assert.equal(result.retry, false);
  assert.ok(result.reasons.includes("failure_non_retryable"));
});

test("research persistence failures retry only when the underlying failure is transient",()=>{
 const transient=evaluateDiscoveryRetry({jobId:"raw-search-write",attempts:1,error:"raw search save failed: database connection timed out",now});
 const permanent=evaluateDiscoveryRetry({jobId:"raw-search-write",attempts:1,error:"raw search save failed: permission denied",now});
 const config=evaluateDiscoveryRetry({jobId:"raw-search-write",attempts:1,error:"raw search save failed: missing database configuration",now});
 assert.equal(transient.retry,true);
 assert.equal(permanent.retry,false);
 assert.equal(config.retry,false);
 assert.equal(JSON.stringify(transient).includes("database connection timed out"),false);
});
