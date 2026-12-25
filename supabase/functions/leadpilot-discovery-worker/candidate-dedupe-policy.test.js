import { deduplicatePublicPostCandidates, selectBalancedPublicPostCandidates } from "./candidate-dedupe-policy.js";

Deno.test("collapses tracking variants of the same public post", () => {
  const result = deduplicatePublicPostCandidates([
    { url: "https://x.com/user/status/123?utm_source=feed", title: "Need a builder" },
    { url: "https://x.com/user/status/123?ref=share", title: "Need a builder" },
  ]);
  if (result.items.length !== 1 || result.duplicateUrlCount !== 1) {
    throw new Error("Tracking variants should resolve to one canonical post");
  }
  if (result.items[0].url !== "https://x.com/user/status/123") {
    throw new Error("Canonical URL was not retained");
  }
});

Deno.test("keeps the duplicate with richer source evidence", () => {
  const result = deduplicatePublicPostCandidates([
    { url: "https://x.com/user/status/123", title: "Need help", description: "Need a contractor." },
    { url: "https://x.com/user/status/123?utm_medium=social", title: "Looking for a contractor", description: "Looking for a civil contractor to build our family home in Pune. Please share quotations and timelines." },
  ]);
  if (!result.items[0].description.includes("quotations and timelines")) {
    throw new Error("Richer source evidence should win");
  }
});

Deno.test("keeps distinct post identifiers as separate candidates", () => {
  const result = deduplicatePublicPostCandidates([
    { url: "https://x.com/user/status/123", title: "Need a builder" },
    { url: "https://x.com/user/status/124", title: "Need a builder" },
  ]);
  if (result.items.length !== 2 || result.duplicateUrlCount !== 0) {
    throw new Error("Distinct posts must not be collapsed");
  }
});

Deno.test("rejects unsupported and malformed post URLs from candidate dedupe", () => {
  const result = deduplicatePublicPostCandidates([
    { url: "https://example.com/search?q=builder", title: "Search results" },
    { url: "not a url", title: "Invalid" },
  ]);
  if (result.items.length !== 0 || result.rejectedUrlCount !== 2) {
    throw new Error("Unsupported URLs should be counted and excluded");
  }
});

Deno.test("preserves a valid publication date when richer duplicate evidence has no date", () => {
  const published = "2026-12-13T10:15:00.000Z";
  const result = deduplicatePublicPostCandidates([
    { url: "https://bsky.app/profile/example.com/post/abc", title: "Need a purifier", description: "Need a water purifier in Pune.", date: published, provider: "bluesky_public_search" },
    { url: "https://bsky.app/profile/example.com/post/abc?utm_source=search", title: "Need a purifier urgently", description: "Need a water purifier urgently in Pune. Please share price and installation details.", date: "", provider: "searxng_self_hosted" },
  ]);
  if (result.items.length !== 1) throw new Error("Expected one canonical post");
  if (result.items[0].description.includes("installation details") !== true) throw new Error("Richer evidence was not retained");
  if (result.items[0].date !== published) throw new Error("Valid publication date was lost during dedupe");
});

Deno.test("preserves publication date when the earlier duplicate has richer text", () => {
  const published = "2026-12-13T10:15:00.000Z";
  const result = deduplicatePublicPostCandidates([
    { url: "https://x.com/user/status/123", title: "Need a builder urgently", description: "Need a builder urgently in Pune. Please send quotation, price, and timeline.", date: "", provider: "searxng_self_hosted" },
    { url: "https://x.com/user/status/123?ref=share", title: "Need a builder", description: "Need a builder in Pune.", date: published, provider: "x_search" },
  ]);
  if (!result.items[0].description.includes("quotation")) throw new Error("Richer evidence was not retained");
  if (result.items[0].date !== published) throw new Error("Date from duplicate provider was not retained");
});

Deno.test("does not replace a valid publication date with an invalid duplicate date", () => {
  const published = "2026-12-13T10:15:00.000Z";
  const result = deduplicatePublicPostCandidates([
    { url: "https://x.com/user/status/123", title: "Need a builder", description: "Need a builder.", date: published },
    { url: "https://x.com/user/status/123", title: "Need a builder urgently", description: "Need a builder urgently in Pune with a quotation.", date: "not-a-date" },
  ]);
  if (result.items[0].date !== published) throw new Error("Valid date was replaced by invalid date");
});

Deno.test("100-case matrix preserves valid dates across duplicate provider evidence", () => {
  const dates = [
    "2026-12-13T00:00:00.000Z",
    "2026-12-13T01:00:00.000Z",
    "2026-12-13T02:00:00.000Z",
    "2026-12-13T03:00:00.000Z",
    "2026-12-13T04:00:00.000Z",
    "2026-12-13T05:00:00.000Z",
    "2026-12-13T06:00:00.000Z",
    "2026-12-13T07:00:00.000Z",
    "2026-12-13T08:00:00.000Z",
    "2026-12-13T09:00:00.000Z"
  ];
  let assertions = 0;
  for (let i = 0; i < dates.length; i++) {
    for (let j = 0; j < 10; j++) {
      const url = "https://bsky.app/profile/example.com/post/matrix" + i + "-" + j;
      const short = { url, title: "Need service", description: "Need service in Pune.", date: dates[i] };
      const rich = { url: url + "?utm_source=feed", title: "Need service urgently", description: "Need service urgently in Pune. Please share quotation and availability.", date: "" };
      const result = deduplicatePublicPostCandidates([short, rich]);
      if (result.items.length !== 1) throw new Error("Duplicate URL not collapsed at case " + assertions);
      if (result.items[0].date !== dates[i]) throw new Error("Publication date lost at case " + assertions);
      if (!result.items[0].description.includes("quotation")) throw new Error("Richer evidence lost at case " + assertions);
      assertions++;
    }
  }
  if (assertions !== 100) throw new Error("Expected 100 assertions, got " + assertions);
});

Deno.test("dedupe falls back to published_at when date is empty", () => {
  const published = "2026-12-13T10:15:00.000Z";
  const result = deduplicatePublicPostCandidates([
    { url: "https://x.com/user/status/456", title: "Need a plumber", description: "Need a plumber in Pune.", date: "", published_at: published },
    { url: "https://x.com/user/status/456?ref=share", title: "Need plumber urgently", description: "Need plumber urgently in Pune with quotation.", date: "invalid" }
  ]);
  if (result.items[0].date !== published) throw new Error("published_at fallback was not preserved");
});


Deno.test("normalizes a valid published_at when the winning duplicate has an invalid date field", () => {
  const published = "2026-12-13T10:15:00.000Z";
  const result = deduplicatePublicPostCandidates([
    { url: "https://x.com/user/status/789", title: "Need a plumber urgently", description: "Need a plumber urgently in Pune with quotation and availability.", date: "invalid", published_at: published },
    { url: "https://x.com/user/status/789?ref=share", title: "Need a plumber", description: "Need a plumber in Pune.", date: "" }
  ]);
  if (result.items[0].date !== published) throw new Error("Valid published_at was not normalized to date");
});

Deno.test("normalizes publishedDate when the winning duplicate has an empty date field", () => {
  const published = "2026-12-13T10:15:00.000Z";
  const result = deduplicatePublicPostCandidates([
    { url: "https://x.com/user/status/790", title: "Need CCTV installation urgently", description: "Need CCTV installation urgently in Pune. Please share quotation and installation availability.", date: "", publishedDate: published },
    { url: "https://x.com/user/status/790?ref=share", title: "Need CCTV", description: "Need CCTV in Pune.", date: "" }
  ]);
  if (result.items[0].date !== published) throw new Error("Valid publishedDate was not normalized to date");
});

Deno.test("single unique candidate normalizes published_at into canonical date",()=>{const result=deduplicatePublicPostCandidates([{url:"https://bsky.app/profile/example/post/123",provider:"bluesky",published_at:"2026-12-11T10:00:00Z",description:"Need a water purifier installation in Pune"}]);if(result.items.length!==1||result.items[0].date!=="2026-12-11T10:00:00Z")throw new Error("unique candidate date was not normalized");});
Deno.test("single unique candidate normalizes publishedDate into canonical date",()=>{const result=deduplicatePublicPostCandidates([{url:"https://bsky.app/profile/example/post/124",provider:"bluesky",publishedDate:"2026-12-11T10:00:00Z",description:"Need CCTV installation in Pune"}]);if(result.items.length!==1||result.items[0].date!=="2026-12-11T10:00:00Z")throw new Error("unique candidate alternate date was not normalized");});

Deno.test("dedupe preserves camelCase publishedAt when richer duplicate wins", () => {
  const published = "2026-12-24T10:15:00.000Z";
  const result = deduplicatePublicPostCandidates([
    { url: "https://bsky.app/profile/example.com/post/pub-at", title: "Need a builder", description: "Need a builder in Pune.", publishedAt: published, provider: "bluesky_public_search" },
    { url: "https://bsky.app/profile/example.com/post/pub-at?utm_source=search", title: "Need a builder urgently", description: "Need a builder urgently in Pune. Please share quotation and availability.", publishedAt: "", provider: "searxng_self_hosted" },
  ]);
  if (result.items.length !== 1 || result.items[0].date !== published) throw new Error("publishedAt was lost during duplicate merge");
});

Deno.test("bounded candidate selection round-robins providers instead of truncating first provider", () => {
  const items = [
    ...Array.from({ length: 8 }, (_, i) => ({ provider: "searxng_self_hosted", id: "s" + i })),
    ...Array.from({ length: 8 }, (_, i) => ({ provider: "bluesky_public_search", id: "b" + i })),
  ];
  const result = selectBalancedPublicPostCandidates(items, 6);
  if (result.selectedCount !== 6 || result.omittedCount !== 10) throw new Error("Candidate cap metrics incorrect");
  if (result.selectedByProvider.searxng_self_hosted !== 3 || result.selectedByProvider.bluesky_public_search !== 3) throw new Error("Candidate budget was not balanced across providers");
  if (result.items.map(x => x.id).join(",") !== "s0,b0,s1,b1,s2,b2") throw new Error("Selection order is not deterministic round-robin");
});

Deno.test("candidate selection preserves all available candidates for a single provider", () => {
  const items = [{ provider: "bluesky_public_search", id: 1 }, { provider: "bluesky_public_search", id: 2 }];
  const result = selectBalancedPublicPostCandidates(items, 60);
  if (result.selectedCount !== 2 || result.omittedCount !== 0 || result.selectedByProvider.bluesky_public_search !== 2) throw new Error("Single-provider selection changed candidate availability");
});

Deno.test("candidate selection safely handles empty input and invalid limits", () => {
  if (selectBalancedPublicPostCandidates([], 10).selectedCount !== 0) throw new Error("Empty input should remain empty");
  const items = [{ provider: "x" }, { provider: "y" }];
  if (selectBalancedPublicPostCandidates(items, -1).selectedCount !== 0) throw new Error("Negative cap should select no candidates");
  if (selectBalancedPublicPostCandidates(items, Number.NaN).selectedCount !== 2) throw new Error("Invalid cap should use the safe default");
});

Deno.test("dedupe retains all provider origins when richer cross-provider duplicate wins", () => {
  const result = deduplicatePublicPostCandidates([
    { url: "https://bsky.app/profile/example.com/post/shared", title: "Need a builder", description: "Need a builder in Pune.", provider: "bluesky_public_search" },
    { url: "https://bsky.app/profile/example.com/post/shared?utm_source=search", title: "Need a builder urgently", description: "Need a builder urgently in Pune. Please share quotation and availability.", provider: "searxng_self_hosted" },
    { url: "https://bsky.app/profile/example.com/post/shared?ref=feed", title: "Need a builder", description: "Need a builder in Pune.", provider: "bluesky_public_search" },
  ]);
  if (result.items.length !== 1 || result.duplicateUrlCount !== 2) throw new Error("Cross-provider duplicates were not collapsed");
  if (result.items[0].provider !== "searxng_self_hosted") throw new Error("Richer provider evidence should remain the primary record");
  if (result.items[0].provider_sources.join(",") !== "bluesky_public_search,searxng_self_hosted") throw new Error("Provider provenance was lost or not deterministic");
});

Deno.test("provider-balanced selection uses all deduplicated provenance without selecting a shared post twice", () => {
  const shared = { provider: "searxng_self_hosted", provider_sources: ["searxng_self_hosted", "bluesky_public_search"], id: "shared" };
  const items = [
    shared,
    { provider: "searxng_self_hosted", provider_sources: ["searxng_self_hosted"], id: "s2" },
    { provider: "searxng_self_hosted", provider_sources: ["searxng_self_hosted"], id: "s3" },
    { provider: "bluesky_public_search", provider_sources: ["bluesky_public_search"], id: "b2" },
    { provider: "bluesky_public_search", provider_sources: ["bluesky_public_search"], id: "b3" },
  ];
  const result = selectBalancedPublicPostCandidates(items, 4);
  if (result.selectedCount !== 4 || new Set(result.items).size !== 4) throw new Error("Shared provenance caused duplicate candidate selection");
  if (result.selectedByProvider.bluesky_public_search !== 2 || result.selectedByProvider.searxng_self_hosted !== 2) throw new Error("Shared provider provenance was not fairly allocated");
  if (result.omittedCount !== 1) throw new Error("Unique candidate omission count is incorrect");
});
