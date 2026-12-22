import test from "node:test";
import assert from "node:assert/strict";
import { buildPublicPostQueries, buildBlueskyPostQueries } from "../../supabase/functions/leadpilot-discovery-worker/query-builder.js";
import { evaluateDiscoveryProviderReadiness } from "../../supabase/functions/leadpilot-discovery-worker/discovery-provider-readiness-policy.js";

const staleNewsConfig = ["google_news_rss", "gdelt_free_news_search"];

test("disabled news keys in a legacy business config cannot enable a provider", () => {
  const readiness = evaluateDiscoveryProviderReadiness({
    configuredSources: staleNewsConfig,
    searxng: { enabled: false, termsReviewed: true, vaultError: false, apiKey: "x".repeat(40), endpoint: "https://search.example.com" },
    bluesky: { enabled: false, termsReviewed: true }
  });
  assert.equal(readiness.ready, false);
  assert.deepEqual(readiness.providers, []);
  assert.equal(readiness.tavily.ready, false);
});

test("approved provider catalog flags control readiness even when legacy config lists news sources", () => {
  const readiness = evaluateDiscoveryProviderReadiness({
    configuredSources: staleNewsConfig,
    searxng: { enabled: true, termsReviewed: true, vaultError: false, apiKey: "x".repeat(40), endpoint: "https://search.example.com" },
    bluesky: { enabled: true, termsReviewed: true }
  });
  assert.equal(readiness.ready, true);
  assert.deepEqual(readiness.providers, ["searxng_customer_posts", "bluesky_customer_posts"]);
  assert.equal(readiness.providers.some(provider => /news|gdelt/i.test(provider)), false);
  assert.equal(readiness.tavily.ready, false);
});

test("Pune construction queries include direct homeowner and contractor demand, not procurement", () => {
  const category = "Construction services";
  const area = "Pune, Maharashtra, India";
  const terms = ["house construction", "home builder", "renovation", "contractor"];
  const publicQueries = buildPublicPostQueries(category, area, terms, ["house construction"]);
  const blueskyQueries = buildBlueskyPostQueries(category, area, terms, ["house construction"]);
  const all = [...publicQueries, ...blueskyQueries];
  assert.ok(all.some(query => /looking for a builder/i.test(query)));
  assert.ok(all.some(query => /need a contractor/i.test(query)));
  assert.ok(all.every(query => /Pune/i.test(query)));
  assert.ok(all.every(query => !/supplier|manufacturer|wholesale|purchase order|\brfq\b|bulk quotation/i.test(query)));
});

test("construction query lanes preserve household intent and exclude news/article wording", () => {
  const queries = buildPublicPostQueries("Construction services", "Pune", ["house construction", "home builder"], []);
  assert.ok(queries.length > 0);
  assert.ok(queries.every(query => /Pune/i.test(query)));
  assert.ok(queries.every(query => !/\bnews\b|\barticle\b|press release/i.test(query)));
  assert.ok(queries.some(query => /house construction/i.test(query)));
});
