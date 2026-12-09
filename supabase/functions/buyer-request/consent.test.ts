import { assert, assertFalse } from "jsr:@std/assert";
import { hasExplicitBuyerRequestConsent } from "./consent.ts";

Deno.test("buyer request requires explicit boolean consent", () => {
  assert(hasExplicitBuyerRequestConsent(true));
  assertFalse(hasExplicitBuyerRequestConsent(false));
  assertFalse(hasExplicitBuyerRequestConsent("true"));
  assertFalse(hasExplicitBuyerRequestConsent(1));
  assertFalse(hasExplicitBuyerRequestConsent(undefined));
  assertFalse(hasExplicitBuyerRequestConsent(null));
});
