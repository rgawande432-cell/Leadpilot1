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

Deno.test("buyer request deduplication normalizes Unicode category and location forms", async () => {
  const contact = "c".repeat(64);
  const day = "2026-12-18";
  const normalized = await createBuyerRequestDedupeKey(contact, "Furniture", "Pune", "Need a sofa", day);
  const fullWidth = await createBuyerRequestDedupeKey(contact, "Ｆｕｒｎｉｔｕｒｅ", "Ｐｕｎｅ", "Need a sofa", day);
  assertEquals(normalized, fullWidth);
});

Deno.test("buyer request requirement normalization uses compatibility normalization", () => {
  assertEquals(
    normalizeBuyerRequestRequirement("Need a ２ＢＨＫ flat"),
    normalizeBuyerRequestRequirement("Need a 2BHK flat"),
  );
});
