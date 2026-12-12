import { summarizeSourceDates } from "./source-date-diagnostics.js";

Deno.test("source date diagnostics keep missing, invalid, future, stale, and fresh distinct", () => {
  const now = Date.parse("2026-12-12T12:00:00.000Z");
  const summary = summarizeSourceDates([
    { provider: "searxng", date: "" },
    { provider: "searxng", date: "not-a-date" },
    { provider: "bluesky", date: "2026-12-13T12:00:00.000Z" },
    { provider: "bluesky", date: "2026-10-01T12:00:00.000Z" },
    { provider: "quora", date: "2026-12-10T12:00:00.000Z" },
  ], now, 21 * 86400000);
  if (summary.total !== 5 || summary.missing !== 1 || summary.invalid !== 1 ||
      summary.future !== 1 || summary.stale !== 1 || summary.fresh !== 1) {
    throw new Error("Date buckets were not kept distinct: " + JSON.stringify(summary));
  }
  if (summary.by_provider.searxng.missing !== 1 || summary.by_provider.searxng.invalid !== 1) {
    throw new Error("Provider-specific date diagnostics are incorrect");
  }
});

Deno.test("source date diagnostics never treat crawl time as publication time", () => {
  const summary = summarizeSourceDates([{ provider: "searxng", date: null }], Date.now());
  if (summary.missing !== 1 || summary.fresh !== 0) {
    throw new Error("Missing publication date must not be silently marked fresh");
  }
});
