import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("../../leadpilot/phase32-35/sales-copilot.js", import.meta.url), "utf8");
const sandbox = { window: {} };
runInNewContext(source, sandbox);
const build = sandbox.window.UrbanLeadsSalesCopilot.buildLeadReplyDraft;

test("English reply draft uses only supplied enquiry and business facts", () => {
  const draft = build({ businessName: "Pune Mobile Hub", leadName: "Asha", message: "Need a laptop under 40000", language: "en" });
  assert.match(draft, /^Hi Asha,/);
  assert.match(draft, /Pune Mobile Hub/);
  assert.match(draft, /Need a laptop under 40000/);
  assert.match(draft, /preferred location/);
  assert.doesNotMatch(draft, /guaranteed|discount|delivery today|₹[0-9]/i);
});

test("Hindi and Marathi drafts are available without changing English UI", () => {
  assert.match(build({ businessName: "Shop", language: "hi" }), /sampark karne ke liye dhanyavaad/);
  assert.match(build({ businessName: "Dukaan", language: "mr" }), /sampark kelyabaddal dhanyavaad/);
});

test("draft safely handles missing and oversized enquiry fields", () => {
  const draft = build({ businessName: "<script>alert(1)</script>", leadName: "", message: "x".repeat(900), language: "en" });
  assert.match(draft, /^Hello,/);
  assert.ok(draft.length < 1200);
  assert.match(draft, /Thank you for contacting/);
});

const page = readFileSync(new URL("../../index.html", import.meta.url), "utf8");

test("CRM exposes an owner-reviewed reply draft in English, Hindi and Marathi", () => {
  assert.ok(page.includes('<script src="/leadpilot/phase32-35/sales-copilot.js"></script>'));
  assert.ok(page.includes('data-replydraft'));
  assert.ok(page.includes('data-replylanguage'));
  assert.ok(page.includes('data-replycopy'));
  assert.match(page, /Draft only\. Review it before sending/);
});
