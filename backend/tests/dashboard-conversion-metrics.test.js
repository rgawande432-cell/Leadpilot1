import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");

test("dashboard calculates closed-deal win rate from Won and Lost outcomes only", () => {
  assert.match(html, /closedCount=wonCount\+lostCount/);
  assert.match(html, /closedWinRate=closedCount\?\(wonCount\/closedCount\*100\)/);
  assert.match(html, /Won \+ Lost/);
});

test("dashboard keeps enquiry-to-sale rate separate from closed-deal win rate", () => {
  assert.match(html, /enquiryWinRate=ls\.length\?\(wonCount\/ls\.length\*100\)/);
  assert.match(html, /Enquiry-to-sale rate/);
  assert.match(html, /Closed-deal win rate/);
});

test("dashboard reports the open pipeline without counting Won or Lost enquiries", () => {
  assert.match(html, /openCount=ls\.length-closedCount/);
  assert.match(html, /Enquiries not yet marked Won or Lost/);
});

test("analytics CSV exports both conversion denominators and open pipeline", () => {
  assert.match(html, /\['Enquiry-to-sale rate',ls\.length\?/);
  assert.match(html, /\['Closed-deal win rate',\(ls\.filter\(l=>l\.status==='Won'\)\.length\+ls\.filter\(l=>l\.status==='Lost'\)\.length\)\?/);
  assert.match(html, /\['Open pipeline',ls\.filter\(l=>l\.status!=='Won'&&l\.status!=='Lost'\)\.length\]/);
});

test("conversion metrics are derived only from saved CRM statuses", () => {
  assert.match(html, /const wonCount=ls\.filter\(l=>l\.status==='Won'\)\.length,lostCount=ls\.filter\(l=>l\.status==='Lost'\)\.length/);
  assert.doesNotMatch(html, /closedWinRate=.*score/);
});
