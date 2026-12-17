import test from "node:test";
import assert from "node:assert/strict";
import { evaluateSourceHealth, isSourceCoolingDown, sourceCooldownMs, sourceRunStatus } from "./source-health-policy.js";

const NOW = Date.parse("2026-12-13T12:00:00.000Z");
const health = (overrides = {}) => ({ status: "failed", consecutive_failures: 2, last_checked_at: new Date(NOW - 60_000).toISOString(), ...overrides });

test("two consecutive failures trigger the base cooldown", () => assert.equal(sourceCooldownMs(2), 30 * 60 * 1000));
test("one failure does not trigger a cooldown", () => assert.equal(sourceCooldownMs(1), 0));
test("three failures double the cooldown", () => assert.equal(sourceCooldownMs(3), 60 * 60 * 1000));
test("four failures quadruple the cooldown", () => assert.equal(sourceCooldownMs(4), 120 * 60 * 1000));
test("repeated failures cap the cooldown at six hours", () => assert.equal(sourceCooldownMs(99), 6 * 60 * 60 * 1000));
test("custom failure threshold is respected", () => assert.equal(sourceCooldownMs(3, 3), 30 * 60 * 1000));
test("custom base cooldown is respected", () => assert.equal(sourceCooldownMs(2, 2, 10_000), 10_000));
test("invalid base cooldown falls back safely", () => assert.equal(sourceCooldownMs(2, 2, -1), 30 * 60 * 1000));
test("cooldown requires failed status", () => assert.equal(isSourceCoolingDown(health({ status: "healthy" }), NOW), false));
test("cooldown requires enough consecutive failures", () => assert.equal(isSourceCoolingDown(health({ consecutive_failures: 1 }), NOW), false));
test("recent failures are cooled down", () => assert.equal(isSourceCoolingDown(health(), NOW), true));
test("expired cooldown permits a new provider attempt", () => assert.equal(isSourceCoolingDown(health({ last_checked_at: new Date(NOW - 31 * 60_000).toISOString() }), NOW), false));
test("future timestamps never suppress a provider", () => assert.equal(isSourceCoolingDown(health({ last_checked_at: new Date(NOW + 60_000).toISOString() }), NOW), false));
test("invalid timestamps never suppress a provider", () => assert.equal(isSourceCoolingDown(health({ last_checked_at: "invalid" }), NOW), false));
test("missing health never suppresses a provider", () => assert.equal(isSourceCoolingDown(null, NOW), false));
test("negative failure counts are treated as zero", () => assert.equal(sourceCooldownMs(-5), 0));
test("fractional failure counts are treated as zero", () => assert.equal(sourceCooldownMs(2.5), 0));
test("disabled source remains disabled", () => assert.equal(sourceRunStatus(false, 4, 0), "disabled"));
test("successful source with no failures is healthy", () => assert.equal(sourceRunStatus(true, 3, 0), "healthy"));
test("successful source with some failures is degraded", () => assert.equal(sourceRunStatus(true, 2, 1), "degraded"));
test("failed source with no success is failed", () => assert.equal(sourceRunStatus(true, 0, 2), "failed"));
test("cooled-down source with no success is not connected", () => assert.equal(sourceRunStatus(true, 0, 0, true), "not_connected"));
test("a recovered provider is not marked not connected", () => assert.equal(sourceRunStatus(true, 1, 0, true), "healthy"));
test("health diagnostics expose remaining cooldown", () => {
  const result = evaluateSourceHealth(health(), NOW);
  assert.equal(result.coolingDown, true);
  assert.equal(result.remainingCooldownMs, 29 * 60_000);
});
test("health diagnostics distinguish invalid timestamps", () => assert.equal(evaluateSourceHealth(health({ last_checked_at: "bad" }), NOW).lastCheckedValid, false));
test("health diagnostics do not return negative remaining cooldown", () => {
  const result = evaluateSourceHealth(health({ last_checked_at: new Date(NOW - 60 * 60_000).toISOString() }), NOW);
  assert.equal(result.remainingCooldownMs, 0);
});


test("100-case provider recovery matrix respects cooldown boundaries and eventual retry", () => {
  let checks = 0;
  for (let failures = 2; failures < 12; failures++) {
    const duration = sourceCooldownMs(failures);
    for (let sample = 0; sample < 10; sample++) {
      const elapsed = Math.floor(duration * sample / 10);
      const record = health({
        consecutive_failures: failures,
        last_checked_at: new Date(NOW - elapsed).toISOString(),
      });
      assert.equal(isSourceCoolingDown(record, NOW), true, "must cool down before expiry: " + failures + "/" + sample);
      checks++;
    }
  }
  assert.equal(checks, 100);
  for (let failures = 2; failures < 12; failures++) {
    const duration = sourceCooldownMs(failures);
    const record = health({
      consecutive_failures: failures,
      last_checked_at: new Date(NOW - duration).toISOString(),
    });
    assert.equal(isSourceCoolingDown(record, NOW), false, "must recover at expiry: " + failures);
  }
});


test("a successful provider with zero approved customer posts is degraded", () => {
  assert.equal(sourceRunStatus(true, 3, 0, false, 0), "degraded");
});

test("a successful provider with approved customer posts remains healthy", () => {
  assert.equal(sourceRunStatus(true, 3, 0, false, 2), "healthy");
});

test("provider errors remain degraded even when some approved posts were returned", () => {
  assert.equal(sourceRunStatus(true, 3, 1, false, 2), "degraded");
});

test("disabled providers stay disabled even when yield is zero", () => {
  assert.equal(sourceRunStatus(false, 3, 0, false, 0), "disabled");
});

test("100-case provider-yield matrix never labels zero approved posts as healthy", () => {
  const providers = ["searxng_self_hosted", "bluesky_public_search", "tavily_search", "linkedin_public_posts", "x_public_posts"];
  let checks = 0;
  for (const provider of providers) {
    for (let sample = 0; sample < 20; sample++) {
      const successes = 1 + (sample % 4);
      const failures = sample % 3 === 0 ? 1 : 0;
      const usableResults = sample % 4 === 0 ? 0 : 1 + (sample % 7);
      const expected = failures > 0 || usableResults === 0 ? "degraded" : "healthy";
      assert.equal(
        sourceRunStatus(true, successes, failures, false, usableResults),
        expected,
        provider + " sample " + sample,
      );
      checks++;
    }
  }
  assert.equal(checks, 100);
});
