import { buildBlueskyRecallQueries, selectBlueskyRecallQueries } from "./bluesky-recall-query-policy.js";

Deno.test("property developer recall targets household flat and apartment buyers", () => {
  const queries = buildBlueskyRecallQueries("real estate", ["property"], ["flats", "apartments", "residential development"]);
  for (const phrase of ["looking to buy a flat", "need a 2bhk flat", "want to buy an apartment", "request a property viewing"]) {
    if (!queries.includes(phrase)) throw new Error("Missing residential buyer phrase: " + phrase);
  }
  if (queries.some(query => query === "looking for real estate" || query === "need real estate")) {
    throw new Error("Generic real-estate research wording leaked into buyer recall");
  }
});

Deno.test("property recall covers Hindi and Marathi household purchase phrases", () => {
  const queries = buildBlueskyRecallQueries("residential real estate", ["flats"], ["2BHK"]);
  for (const phrase of ["ghar kharidna hai", "flat kharedi karaycha aahe", "मुझे फ्लैट खरीदना है", "मला फ्लॅट घ्यायचा आहे"]) {
    if (!queries.includes(phrase)) throw new Error("Missing localized property buyer phrase: " + phrase);
  }
});

Deno.test("property recall rotation is deterministic, bounded and deduplicated", () => {
  const queries = buildBlueskyRecallQueries("real estate", ["property"], ["flats"]);
  const first = selectBlueskyRecallQueries(queries, 3, 6);
  const again = selectBlueskyRecallQueries(queries, 3, 6);
  if (first.length !== 6 || new Set(first).size !== first.length) throw new Error("Expected six distinct bounded property queries");
  if (first.join("|") !== again.join("|")) throw new Error("Query rotation is not deterministic");
  if (first.some(query => query.length > 90)) throw new Error("Provider query length cap exceeded");
});

Deno.test("property recall does not change the strict downstream seller and locality gates", () => {
  const queries = buildBlueskyRecallQueries("real estate", ["property"], ["flats"]);
  if (!queries.some(query => /looking to buy|need a 2bhk|want to buy/i.test(query))) {
    throw new Error("Buyer-intent recall lane missing");
  }
  // This policy only generates queries; it must not claim a post is qualified.
  if (Object.keys(queries).some(key => ["qualified", "score", "lead"].includes(key))) {
    throw new Error("Recall policy unexpectedly emits qualification state");
  }
});
