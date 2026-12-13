import test from "node:test";
import assert from "node:assert/strict";
import { evaluateDiscoveryProviderReadiness } from "../../supabase/functions/leadpilot-discovery-worker/discovery-provider-readiness-policy.js";

const validSearx = { enabled: true, termsReviewed: true, vaultError: false, apiKey: "x".repeat(40), endpoint: "https://search.example.com" };
const validBluesky = { enabled: true, termsReviewed: true };

test("both approved free-first providers can be ready together", () => {
  const result = evaluateDiscoveryProviderReadiness({ searxng: validSearx, bluesky: validBluesky });
  assert.equal(result.ready, true);
  assert.deepEqual(result.providers, ["searxng_customer_posts", "bluesky_customer_posts"]);
});

test("SearXNG requires enabled source, reviewed terms, vault key and safe HTTPS endpoint", () => {
  for (const patch of [
    { enabled: false }, { termsReviewed: false }, { vaultError: true },
    { apiKey: "" }, { apiKey: "short" }, { endpoint: "http://search.example.com" },
    { endpoint: "https://user:pass@search.example.com" }, { endpoint: "https://search.example.com/path?q=secret" },
    { endpoint: "https://localhost" }, { endpoint: "https://127.0.0.1" },
    { endpoint: "https://metadata.google.internal" }, { endpoint: "https://search.example.com:8443" }
  ]) {
    const result = evaluateDiscoveryProviderReadiness({ searxng: { ...validSearx, ...patch }, bluesky: {} });
    assert.equal(result.searxng.ready, false, JSON.stringify(patch));
    assert.equal(result.ready, false, JSON.stringify(patch));
  }
});

test("Bluesky requires explicit enablement and terms review", () => {
  for (const patch of [{ enabled: false, termsReviewed: true }, { enabled: true, termsReviewed: false }, {}]) {
    const result = evaluateDiscoveryProviderReadiness({ searxng: {}, bluesky: patch });
    assert.equal(result.bluesky.ready, false);
    assert.equal(result.ready, false);
  }
});

test("a ready Bluesky provider remains usable when SearXNG credentials are unavailable", () => {
  const result = evaluateDiscoveryProviderReadiness({ searxng: { enabled: true, termsReviewed: true, vaultError: true }, bluesky: validBluesky });
  assert.equal(result.ready, true);
  assert.deepEqual(result.providers, ["bluesky_customer_posts"]);
  assert.equal(result.primaryProvider, "bluesky_customer_posts");
});

test("paid Tavily remains disabled under free-first policy", () => {
  const result = evaluateDiscoveryProviderReadiness({ searxng: validSearx, bluesky: validBluesky });
  assert.equal(result.tavily.ready, false);
  assert.deepEqual(result.tavily.reasons, ["paid_provider_disabled_by_free_first_policy"]);
});

test("malformed provider configuration fails closed without throwing", () => {
  for (const input of [null, {}, { searxng: null, bluesky: null }, { searxng: { enabled: 1, termsReviewed: "yes" }, bluesky: { enabled: 1, termsReviewed: true } }]) {
    assert.doesNotThrow(() => evaluateDiscoveryProviderReadiness(input || {}));
    assert.equal(evaluateDiscoveryProviderReadiness(input || {}).ready, false);
  }
});
