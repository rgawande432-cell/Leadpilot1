import test from "node:test";
import assert from "node:assert/strict";
import { buildPublicPostQueries, buildBlueskyPostQueries, buildTargetedPublicPostQueries, buildBroadBlueskyPostQueries, chooseBusinessCategory } from "../../supabase/functions/leadpilot-discovery-worker/query-builder.js";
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

test("buyer-authored construction demand uses household-first phrases in each approved lane", () => {
  const category = "Construction services";
  const area = "Pune, Maharashtra, India";
  const terms = ["house construction", "home builder", "renovation", "contractor"];
  const publicQueries = buildPublicPostQueries(category, area, terms, []);
  const blueskyQueries = buildBlueskyPostQueries(category, area, terms, []);
  assert.ok(publicQueries.length > 0 && publicQueries.length <= 6);
  assert.ok(blueskyQueries.length > 0);
  assert.ok(blueskyQueries.every(query => query.length <= 180));
  assert.ok(publicQueries.some(query => /ghar banwana hai/i.test(query)));
  assert.ok(publicQueries.some(query => /घर बनवाना है/.test(query)));
  assert.ok(blueskyQueries.some(query => /looking for a home builder for my house/i.test(query)));
  assert.ok(blueskyQueries.some(query => /need a contractor for house construction/i.test(query)));
  assert.ok([...publicQueries, ...blueskyQueries].every(query => /Pune/i.test(query)));
});

test("construction buyer query lanes do not turn seller or procurement phrases into demand", () => {
  const publicQueries = buildPublicPostQueries("Construction services", "Pune", ["house construction", "contractor"], []);
  const blueskyQueries = buildBlueskyPostQueries("Construction services", "Pune", ["house construction", "contractor"], []);
  const all = [...publicQueries, ...blueskyQueries].join(" ").toLowerCase();
  assert.doesNotMatch(all, /supplier|manufacturer|wholesale|distributor|purchase order|\brfq\b|tender|subcontractor/);
  assert.match(all, /looking for a home builder/);
  assert.match(all, /need a contractor for house construction/);
});

test("targeted construction public-post queries retain locality and cover every approved host", () => {
  const queries = buildTargetedPublicPostQueries(
    "Construction services",
    "Pune, Maharashtra, India",
    ["house construction", "home builder", "renovation", "contractor"],
    ["house construction"]
  );
  const hosts = ["linkedin.com/posts", "x.com", "quora.com", "bsky.app/profile"];
  assert.ok(queries.length > 0);
  assert.ok(queries.every(query => query.length <= 220));
  assert.ok(queries.every(query => /Pune/i.test(query)));
  for (const host of hosts) {
    assert.ok(queries.some(query => query.includes("site:" + host)), "missing approved host lane: " + host);
  }
  assert.ok(queries.some(query => /घर बनवाना है|मकान बनवाना है/.test(query)));
  assert.ok(queries.some(query => /घर बांधायचं आहे|कंत्राटदार हवा/.test(query)));
  assert.ok(queries.every(query => !/\b(?:supplier|manufacturer|wholesale|distributor|purchase order|rfq|tender|subcontractor)\b/i.test(query)));
});

test("broad Bluesky recall queries stay bounded and are not treated as locality proof", () => {
  const queries = buildBroadBlueskyPostQueries(
    "Construction services",
    ["house construction", "home builder", "contractor"],
    ["house construction"],
    0,
    6
  );
  assert.ok(queries.length > 0 && queries.length <= 6);
  assert.ok(queries.every(query => query.length <= 180));
  assert.ok(queries.every(query => !/^India\s/i.test(query)));
  assert.ok(queries.some(query => /house construction|contractor|घर बनवाना है/i.test(query)));
  // This is a recall-only query lane; downstream locality evidence remains mandatory.
});

test("true homeowner construction contractor profile stays in the construction buyer lane", () => {
  const category = chooseBusinessCategory(
    "Construction services",
    "Construction contractor",
    ["Turnkey house construction", "development of flats", "home renovation"],
    "We build individual homes for homeowners, provide civil contracting, house construction estimates and renovation."
  );
  assert.equal(category, "Construction services");
  const publicQueries = buildPublicPostQueries(
    category,
    "Pune, Maharashtra, India",
    ["house construction", "home builder", "contractor", "renovation"],
    ["Turnkey house construction", "development of flats", "home renovation"]
  );
  const blueskyQueries = buildBlueskyPostQueries(
    category,
    "Pune",
    ["house construction", "home builder", "contractor", "renovation"],
    ["Turnkey house construction", "development of flats", "home renovation"]
  );
  assert.ok(publicQueries.some(query => /looking for a builder|need a contractor/i.test(query)));
  assert.ok(publicQueries.some(query => /घर बनवाना है|मकान बनवाना है/.test(query)));
  assert.ok(blueskyQueries.some(query => /looking for a home builder for my house/i.test(query)));
  assert.ok(blueskyQueries.some(query => /need a contractor for house construction/i.test(query)));
  assert.ok([...publicQueries, ...blueskyQueries].every(query => /Pune/i.test(query)));
  assert.ok(blueskyQueries.every(query => !/looking to buy a flat|looking for a flat/i.test(query)));
});

test("explicit real-estate and reaal estate profiles retain residential buyer routing", () => {
  assert.equal(
    chooseBusinessCategory("Service", "Real estate", ["homes", "flats"], ""),
    "real estate"
  );
  assert.equal(
    chooseBusinessCategory(
      "Construction services",
      "Construction",
      ["Construction", "development of flats"],
      "We are a reaal estate development company selling residential flats."
    ),
    "real estate"
  );
  const queries = buildBlueskyPostQueries(
    "real estate",
    "Pune",
    ["flat", "apartment", "2BHK"],
    ["homes", "flats"]
  );
  assert.ok(queries.some(query => /looking to buy a flat/i.test(query)));
});
