import { isFreshPublishedDate, MAX_PUBLIC_POST_AGE_MS } from "./freshness.ts";

const now = Date.parse("2026-12-17T18:00:00.000Z");

Deno.test("public post freshness rejects missing and invalid publication dates", () => {
  if (isFreshPublishedDate("", now)) throw new Error("Missing publication date must not be fresh");
  if (isFreshPublishedDate("7mo", now)) throw new Error("Relative/invalid publication date must not be fresh");
  if (isFreshPublishedDate(null, now)) throw new Error("Null publication date must not be fresh");
});

Deno.test("public post freshness rejects future publication dates", () => {
  if (isFreshPublishedDate("2026-12-18T00:00:00.000Z", now)) throw new Error("Future publication date must not be fresh");
});

Deno.test("public post freshness accepts only dates inside the configured 21-day window", () => {
  if (!isFreshPublishedDate("2026-12-17T17:59:59.000Z", now)) throw new Error("Recent valid publication date should be fresh");
  if (!isFreshPublishedDate(new Date(now - MAX_PUBLIC_POST_AGE_MS).toISOString(), now)) throw new Error("21-day boundary should be inclusive");
  if (isFreshPublishedDate(new Date(now - MAX_PUBLIC_POST_AGE_MS - 1).toISOString(), now)) throw new Error("Older post must not be fresh");
});
