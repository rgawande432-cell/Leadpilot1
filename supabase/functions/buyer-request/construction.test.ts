import { assertEquals } from "jsr:@std/assert@1";
import { validateConstructionPurchase } from "./construction.ts";

Deno.test("accepts valid construction material quantities and units", () => {
  for (const [category, quantity, unit] of [
    ["Cement", "500", "Bags"],
    ["TMT Steel", "2", "Metric tons"],
    ["Bricks", "10000", "Pieces"],
    ["Sand", "1200", "Cubic feet"],
    ["Aggregate", "30", "Cubic metres"],
  ]) assertEquals(validateConstructionPurchase(category, quantity, unit).valid, true);
});

Deno.test("rejects non-construction categories, invalid quantities and mismatched units", () => {
  assertEquals(validateConstructionPurchase("Office Chairs", "10", "Pieces").valid, false);
  assertEquals(validateConstructionPurchase("Cement", "0", "Bags").valid, false);
  assertEquals(validateConstructionPurchase("TMT Steel", "2", "Bags").valid, false);
  assertEquals(validateConstructionPurchase("  TMT   Steel  ", "2", "Metric tons").valid, true);
});
