import test from "node:test";
import assert from "node:assert/strict";
import { deduplicatePublicPostCandidates } from "./candidate-dedupe-policy.js";

test("collapses tracking variants and keeps richer evidence", () => {
  const result = deduplicatePublicPostCandidates([
    { url: "https://x.com/user/status/123?utm_source=feed", description: "Need help." },
    { url: "https://x.com/user/status/123?ref=share", description: "Looking for a civil contractor in Pune; please share quotations and timelines." }
  ]);
  assert.equal(result.items.length, 1);
  assert.equal(result.duplicateUrlCount, 1);
  assert.match(result.items[0].description, /quotations and timelines/);
});
test("rejects unsupported URLs and keeps distinct post IDs", () => {
  const result = deduplicatePublicPostCandidates([
    { url: "https://example.com/search?q=builder" },
    { url: "https://x.com/user/status/123" },
    { url: "https://x.com/user/status/124" }
  ]);
  assert.equal(result.items.length, 2);
  assert.equal(result.rejectedUrlCount, 1);
});
test("preserves valid publication date from duplicate evidence", () => {
  const date = "2026-12-13T10:15:00.000Z";
  const result = deduplicatePublicPostCandidates([
    { url: "https://x.com/user/status/123", description: "Longer buyer request with quotation and timeline.", date: "" },
    { url: "https://x.com/user/status/123?ref=share", description: "Short.", date }
  ]);
  assert.equal(result.items[0].date, date);
});
