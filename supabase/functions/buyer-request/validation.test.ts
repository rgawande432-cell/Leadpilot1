import { assertEquals } from "jsr:@std/assert@1";
import { hasMeaningfulBuyerCategory, validateBuyerRequestInput } from "./validation.ts";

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

const valid = { category:"Home Furniture", location:"Baner, Pune", requirement:"Need a six-seat dining table for my home.", name:"Test Buyer", phone:"+91 98765 43210", email:"", consent:true, preferredContactMethod:"no_preference" };
Deno.test("accepts explicitly consented phone and email-only requests", () => {
  assertEquals(validateBuyerRequestInput(valid), null);
  assertEquals(validateBuyerRequestInput({...valid, phone:"", email:"buyer@example.com"}), null);
});
Deno.test("fails closed for missing or non-boolean consent", () => {
  for (const consent of [undefined, null, false, "true", 1]) assertEquals(validateBuyerRequestInput({...valid, consent})?.status, 400);
});
Deno.test("rejects incomplete, malformed and spam submissions", () => {
  for (const change of [{category:"!!!"},{location:" "},{requirement:"Need table"},{name:"A"},{phone:"",email:""},{phone:"abc1234567"},{email:"bad@"},{requirement:"aaaaaaaaaaaaaaaaaaaaaaaa"},{requirement:"Need a table click here now to earn money fast"}]) {
    assertEquals(validateBuyerRequestInput({...valid,...change})?.status, change.requirement?.includes("earn money") || change.requirement?.startsWith("aaaa") ? 422 : 400);
  }
});
Deno.test("preference requires corresponding contact channel; no preference accepts either", () => {
  assertEquals(validateBuyerRequestInput({...valid,phone:"",email:"buyer@example.com",preferredContactMethod:"whatsapp"})?.status,400);
  assertEquals(validateBuyerRequestInput({...valid,email:"",preferredContactMethod:"email"})?.status,400);
  assertEquals(validateBuyerRequestInput({...valid,phone:"",email:"buyer@example.com"}) ,null);
});
