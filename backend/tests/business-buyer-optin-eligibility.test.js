import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");

test("buyer-request opt-in cannot be enabled before public profile eligibility", () => {
  assert.match(html, /name="buyer_requests_enabled" type="checkbox" disabled/);
  assert.match(html, /buyer_requests_enabled\.disabled=!f\.elements\.public_listing_enabled\.checked/);
  assert.match(html, /buyer_requests_enabled\.checked=!!biz\?\.public_listing_enabled&&!!biz\?\.buyer_requests_enabled/);
});

test("turning off public profile visibility also clears buyer-request opt-in", () => {
  assert.match(html, /buyerRequests\.disabled=!listing/);
  assert.match(html, /if\(!listing\)\{phone\.checked=false;buyerRequests\.checked=false;\}/);
  assert.match(html, /buyer_requests_enabled:\$\('businessForm'\)\.elements\.public_listing_enabled\.checked&&\$\('businessForm'\)\.elements\.buyer_requests_enabled\.checked/);
});

test("buyer-request sharing remains explicit and consent-gated", () => {
  assert.match(html, /Customer contact details are shared only when the customer explicitly consents/);
  assert.match(html, /Receive relevant UrbanLeads buyer requests/);
});
