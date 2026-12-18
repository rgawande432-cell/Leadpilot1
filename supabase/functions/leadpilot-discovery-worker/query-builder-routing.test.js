import { buildBlueskyPostQueries, buildDiscoveryQueries, buildPublicPostQueries, buildTargetedPublicPostQueries, chooseBusinessCategory } from "./query-builder.js";

const propertyProfile = {
  niche: "Service",
  businessType: "real estate",
  services: ["construction building", "homes", "flats"],
  area: "Pune",
};

Deno.test("residential property developer is routed to home-buyer intent, not contractor demand", () => {
  const category = chooseBusinessCategory(propertyProfile.niche, propertyProfile.businessType, propertyProfile.services);
  if (category !== "real estate") throw new Error("Expected real-estate buyer category, got: " + category);
  const queries = buildDiscoveryQueries(category, propertyProfile.area, propertyProfile.services, { audience: "home buyers" });
  if (!queries.some((query) => /looking to buy a flat|looking for an apartment|need a 2BHK/i.test(query))) throw new Error("Residential buyer lanes missing");
  if (queries.some((query) => /need a contractor|house construction quote|looking for a builder/i.test(query))) throw new Error("Contractor demand leaked into a property sales profile");
});

Deno.test("public post and Bluesky lanes target residential property buyers for property developers", () => {
  const publicQueries = buildPublicPostQueries("real estate", propertyProfile.area, ["real estate"], propertyProfile.services);
  const targeted = buildTargetedPublicPostQueries("real estate", propertyProfile.area, ["real estate"], propertyProfile.services);
  const bluesky = buildBlueskyPostQueries("real estate", propertyProfile.area, ["real estate"], propertyProfile.services);
  for (const queries of [publicQueries, targeted, bluesky]) {
    if (!queries.some((query) => /looking to buy a flat|2BHK|property viewing|apartment/i.test(query))) {
      throw new Error("Residential property buyer wording missing");
    }
    if (queries.some((query) => /need a contractor|house construction quote|ghar banwana/i.test(query))) {
      throw new Error("Construction contractor wording leaked into property sales search");
    }
  }
});

Deno.test("construction service companies remain routed to household construction demand", () => {
  const category = chooseBusinessCategory("Construction services", "Construction", ["home construction", "renovation"]);
  if (category !== "Construction services") throw new Error("Construction service category changed unexpectedly");
  const queries = buildPublicPostQueries(category, "Pune", ["home construction", "renovation"], ["contractor"]);
  if (!queries.some((query) => /looking for a builder|need a contractor|house construction/i.test(query))) {
    throw new Error("Construction service buyer lanes missing");
  }
  if (queries.some((query) => /looking to buy a flat|need a 2BHK/i.test(query))) {
    throw new Error("Property sales lane leaked into construction service search");
  }
});
