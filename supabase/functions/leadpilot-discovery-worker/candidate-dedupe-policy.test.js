import { deduplicatePublicPostCandidates } from "./candidate-dedupe-policy.js";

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
