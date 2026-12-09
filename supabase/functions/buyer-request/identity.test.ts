import { assertEquals, assertNotEquals } from "jsr:@std/assert";
import { createBuyerRequestDedupeKey, normalizeBuyerRequestRequirement } from "./identity.ts";

Deno.test("buyer requirement normalization is stable across spacing and case", () => {
  assertEquals(
    normalizeBuyerRequestRequirement("  Need   a Modular KITCHEN  "),
    normalizeBuyerRequestRequirement("need a modular kitchen"),
  );
});

Deno.test("same contact can submit different genuine requirements on the same day", async () => {
  const common = ["a".repeat(64), "modular kitchen", "pune", "2026-12-07"] as const;
  const first = await createBuyerRequestDedupeKey(common[0], common[1], common[2], "Need a 2BHK modular kitchen", common[3]);
  const second = await createBuyerRequestDedupeKey(common[0], common[1], common[2], "Need an office reception desk", common[3]);
  assertNotEquals(first, second);
});

Deno.test("retries of the same normalized requirement remain idempotent", async () => {
  const common = ["b".repeat(64), "AC repair", "pune", "2026-12-07"] as const;
  const first = await createBuyerRequestDedupeKey(common[0], common[1], common[2], "Need AC repair this week", common[3]);
  const retry = await createBuyerRequestDedupeKey(common[0], common[1], common[2], "  NEED   AC REPAIR THIS WEEK ", common[3]);
  assertEquals(first, retry);
});

Deno.test("dedupe identity normalizes Unicode compatibility forms in category and location", async () => {
  const contact = "c".repeat(64);
  const first = await createBuyerRequestDedupeKey(
    contact, "ＡＣ Repair", "Pune, Maharashtra", "Need AC repair", "2026-12-09",
  );
  const normalized = await createBuyerRequestDedupeKey(
    contact, "AC Repair", "Pune, Maharashtra", "Need AC repair", "2026-12-09",
  );
  assertEquals(first, normalized);
});

Deno.test("dedupe identity keeps different locations distinct after normalization", async () => {
  const contact = "d".repeat(64);
  const pune = await createBuyerRequestDedupeKey(
    contact, "AC Repair", "Pune, Maharashtra", "Need AC repair", "2026-12-09",
  );
  const mumbai = await createBuyerRequestDedupeKey(
    contact, "AC Repair", "Mumbai, Maharashtra", "Need AC repair", "2026-12-09",
  );
  assertNotEquals(pune, mumbai);
});
