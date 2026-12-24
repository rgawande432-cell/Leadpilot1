import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveSourcePublicationDate } from "../../supabase/functions/leadpilot-discovery-worker/source-publication-date-policy.js";

const now = Date.parse("2026-12-17T00:00:00.000Z");

test("uses provider date field", () => assert.equal(resolveSourcePublicationDate({ date: "2026-12-10" }, now), "2026-12-10"));
test("uses provider published_at field", () => assert.equal(resolveSourcePublicationDate({ published_at: "2026-12-10T10:00:00Z" }, now), "2026-12-10T10:00:00Z"));
test("supports camel-case publishedAt", () => assert.equal(resolveSourcePublicationDate({ publishedAt: "2026-12-10" }, now), "2026-12-10"));
test("supports publishedDate", () => assert.equal(resolveSourcePublicationDate({ publishedDate: "2026-12-10" }, now), "2026-12-10"));
test("prefers date over fallback provider fields", () => assert.equal(resolveSourcePublicationDate({ date: "2026-12-09", published_at: "2026-12-10" }, now), "2026-12-09"));
test("ignores crawl created_at when publication date is absent", () => assert.equal(resolveSourcePublicationDate({ created_at: "2026-12-10T10:00:00Z" }, now), ""));
test("ignores fetched_at when publication date is absent", () => assert.equal(resolveSourcePublicationDate({ fetched_at: "2026-12-10T10:00:00Z" }, now), ""));
test("ignores indexed_at when publication date is absent", () => assert.equal(resolveSourcePublicationDate({ indexed_at: "2026-12-10T10:00:00Z" }, now), ""));
test("returns empty when every publication field is missing", () => assert.equal(resolveSourcePublicationDate({}, now), ""));
test("returns empty for null item", () => assert.equal(resolveSourcePublicationDate(null, now), ""));
test("returns empty for array item", () => assert.equal(resolveSourcePublicationDate([], now), ""));
test("returns empty for string item", () => assert.equal(resolveSourcePublicationDate("2026-12-10", now), ""));
test("does not accept impossible calendar date", () => assert.equal(resolveSourcePublicationDate({ date: "2026-02-31" }, now), ""));
test("does not accept malformed date", () => assert.equal(resolveSourcePublicationDate({ date: "yesterday" }, now), ""));
test("does not accept future publication date", () => assert.equal(resolveSourcePublicationDate({ date: "2027-01-01" }, now), ""));
test("falls through invalid date to valid provider publication field", () => assert.equal(resolveSourcePublicationDate({ date: "2026-02-31", published_at: "2026-12-10" }, now), "2026-12-10"));
test("trims provider timestamp", () => assert.equal(resolveSourcePublicationDate({ date: " 2026-12-10 " }, now), "2026-12-10"));
test("does not mutate source item", () => {
 const item = { date: "2026-12-10", created_at: "2026-12-11" };
 const before = structuredClone(item);
 resolveSourcePublicationDate(item, now);
 assert.deepEqual(item, before);
});
test("repeated resolution is deterministic", () => {
 const item = { date: "2026-12-10T10:00:00Z" };
 assert.equal(resolveSourcePublicationDate(item, now), resolveSourcePublicationDate(item, now));
});
test("legacy Reddit search result with blank published_at does not inherit ingestion timestamp", () => {
 const item = { provider: "searxng_self_hosted", published_at: "", created_at: "2026-12-04T11:13:39Z", title: "Real Estate Rant" };
 assert.equal(resolveSourcePublicationDate(item, now), "");
});

test("discovery worker uses provider publication provenance and never substitutes crawl time",()=>{
 const worker=readFileSync(new URL("../../supabase/functions/leadpilot-discovery-worker/index.ts",import.meta.url),"utf8");
 assert.match(worker,/resolveSourcePublicationDate/);
 assert.match(worker,/const validRawPublicationDate=\(value:any\)=>resolveSourcePublicationDate\(value\)/);
 const dedupePolicy=readFileSync(new URL("../../supabase/functions/leadpilot-discovery-worker/raw-research-dedupe-policy.js",import.meta.url),"utf8");
 assert.match(dedupePolicy,/resolveSourcePublicationDate\(winner\)\s*\|\|\s*resolveSourcePublicationDate\(other\)/);
});
