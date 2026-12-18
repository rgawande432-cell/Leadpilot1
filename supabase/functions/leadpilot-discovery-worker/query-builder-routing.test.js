import { buildBlueskyPostQueries, buildDiscoveryQueries, buildPublicPostQueries, buildTargetedPublicPostQueries, chooseBusinessCategory } from "./query-builder.js";

const profile = {
  niche: "Service",
  businessType: "real estate",
  services: ["construction building", "homes", "flats"],
  area: "Pune",
};

Deno.test("construction services take priority over broad real-estate profile labels", () => {
  const category = chooseBusinessCategory(profile.niche, profile.businessType, profile.services);
  if (category !== "construction building") throw new Error("Expected construction-specific category, got: " + category);
});

Deno.test("discovery queries target house construction rather than generic real-estate browsing", () => {
  const category = chooseBusinessCategory(profile.niche, profile.businessType, profile.services);
  const queries = buildDiscoveryQueries(category, profile.area, profile.services, { audience: "new home searching" });
  if (!queries.some((query) => /builder|contractor|house construction/i.test(query))) throw new Error("Construction buyer lanes missing");
  if (queries.some((query) => /looking to buy a flat|looking for an apartment|need a 2BHK/i.test(query))) throw new Error("Broad property-shopping lane leaked into construction search");
});

Deno.test("public post queries prefer construction intent when real-estate and construction terms coexist", () => {
  const queries = buildPublicPostQueries("real estate", profile.area, ["real estate"], profile.services);
  if (!queries.some((query) => /looking for a builder|need a contractor|house construction/i.test(query))) throw new Error("Construction public-post lanes missing");
  if (queries.some((query) => /looking to buy a flat|looking for an apartment|need a 2BHK/i.test(query))) throw new Error("Property-shopping lane must not outrank construction service demand");
});

Deno.test("targeted public-post and Bluesky lanes retain construction buyer wording", () => {
  const targeted = buildTargetedPublicPostQueries("real estate", profile.area, ["real estate"], profile.services);
  const bluesky = buildBlueskyPostQueries("real estate", profile.area, ["real estate"], profile.services);
  if (!targeted.some((query) => /need a builder|need a contractor|house construction quote/i.test(query))) throw new Error("Targeted construction intent missing");
  if (!bluesky.some((query) => /home builder|house construction/i.test(query))) throw new Error("Bluesky construction intent missing");
});


Deno.test("construction intent in configured discovery keywords outranks a generic real-estate business label", () => {
  const configuredKeywords = ["construction building", "flats", "homes", "real estate", "Service"];
  const category = chooseBusinessCategory("Service", "real estate", configuredKeywords);
  if (category !== "construction building") throw new Error("Expected config keyword to select construction category, got: " + category);
  const queries = buildDiscoveryQueries(category, "Pune", configuredKeywords);
  if (!queries.some((query) => /builder|contractor|house construction/i.test(query))) throw new Error("Configured construction buyer lanes missing");
});

Deno.test("construction targeted queries avoid generic service-price noise", () => {
  const queries = buildTargetedPublicPostQueries("real estate", "Pune", ["real estate"], ["construction services", "homes"]);
  if (queries.some((query) => /mujhe construction services ka price chahiye|mala construction services sathi quotation/i.test(query))) {
    throw new Error("Generic construction-services price query leaked into buyer discovery");
  }
  if (!queries.some((query) => /need a builder house construction|house construction quote house construction|ghar banwana hai house construction/i.test(query))) {
    throw new Error("Specific household construction buyer intent is missing");
  }
});

Deno.test("non-construction targeted categories retain regional language query variants", () => {
  const queries = buildTargetedPublicPostQueries("water purifier", "Pune", ["water purifier"], []);
  if (!queries.some((query) => /mujhe water purifier chahiye/i.test(query))) {
    throw new Error("Regional buyer-intent variants should remain for specific product categories");
  }
});
