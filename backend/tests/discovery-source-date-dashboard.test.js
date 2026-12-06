import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");

test("scan queue shows publication date quality separately from lead qualification", () => {
  assert.match(html, /source_date_diagnostics/);
  assert.match(html, /Publication date quality/);
  assert.match(html, /stats\.missing/);
  assert.match(html, /stats\.fresh/);
});
