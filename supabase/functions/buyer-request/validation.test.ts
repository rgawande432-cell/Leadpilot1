import { assertEquals } from "jsr:@std/assert@1";
import { hasMeaningfulBuyerCategory } from "./validation.ts";

Deno.test("accepts short but meaningful universal categories", () => {
  for (const category of ["AC", "AI", "IT", "Solar", "AC Repair", "Home Furniture"]) {
    assertEquals(hasMeaningfulBuyerCategory(category), true, category);
  }
});

Deno.test("rejects punctuation, whitespace and one-character categories", () => {
  for (const category of ["!!!", "---", "  ", "A", "1", "🙂🙂"]) {
    assertEquals(hasMeaningfulBuyerCategory(category), false, category);
  }
});

Deno.test("supports Unicode category names", () => {
  assertEquals(hasMeaningfulBuyerCategory("मरम्मत सेवा"), true);
});
