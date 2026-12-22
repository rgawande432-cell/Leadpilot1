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

const valid = { category:"Home Furniture", location:"Baner, Pune", requirement:"Need a six-seat dining table for my home.", name:"Test Buyer", phone:"+91 98765 43210", email:"", consent:true };
Deno.test("accepts an explicitly consented phone buyer request", () => assertEquals(validateBuyerRequestInput(valid), null));
Deno.test("accepts email-only buyer requests without inventing a phone number", () => {
  assertEquals(validateBuyerRequestInput({...valid, phone:"", email:"buyer@example.com"}), null);
});
Deno.test("fails closed when consent is missing, false, or not boolean true", () => {
  for (const consent of [undefined, null, false, "true", 1]) {
    const result = validateBuyerRequestInput({...valid, consent});
    assertEquals(result?.status, 400);
    assertEquals(result?.error, "Please agree to share your request with relevant opted-in businesses.");
  }
});
Deno.test("rejects incomplete category, locality, requirement, name, or contact", () => {
  for (const change of [{category:"!!!"},{location:" "},{requirement:"Need table"},{name:"A"},{phone:"",email:""}]) {
    assertEquals(validateBuyerRequestInput({...valid,...change})?.status, 400);
  }
});
Deno.test("rejects invalid phone syntax and digit counts", () => {
  for (const phone of ["abc1234567","123456","1234567890123456","++91 98765 43210", "91+98765 43210"]) {
    assertEquals(validateBuyerRequestInput({...valid,phone})?.status,400,phone);
  }
});
Deno.test("rejects malformed email addresses", () => {
  for (const email of ["buyer@","@example.com","buyer example.com","buyer@example"]) {
    assertEquals(validateBuyerRequestInput({...valid,phone:"",email})?.status,400,email);
  }
});
Deno.test("rejects repetitive, link-heavy, and known spam requirements", () => {
  for (const requirement of ["aaaaaaaaaaaaaaaaaaaaaaaa","Need a table https://a.example https://b.example https://c.example","Need a table, click here now to earn money fast"]) {
    assertEquals(validateBuyerRequestInput({...valid,requirement})?.status,422,requirement);
  }
});
Deno.test("does not reject a genuine AC category or a single relevant product link", () => {
  assertEquals(validateBuyerRequestInput({...valid,category:"AC",requirement:"Need an AC repair service at my home. Product reference: https://example.com/item"}),null);
});
