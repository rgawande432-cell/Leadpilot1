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
