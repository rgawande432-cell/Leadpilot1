import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const settings = readFileSync(new URL("../../searxng-gateway/settings.yml", import.meta.url), "utf8");

test("SearXNG only retains the two configured stable free search engines", () => {
  const keepOnly = settings.match(/keep_only:\n((?:\s+- [a-z]+\n)+)/);
  assert.ok(keepOnly);
  assert.deepEqual(keepOnly[1].match(/- ([a-z]+)/g), ["- bing", "- startpage"]);
});

test("Yahoo is not enabled while its parser selector is failing", () => {
  assert.doesNotMatch(settings, /- yahoo/);
  assert.doesNotMatch(settings, /name: yahoo/);
});

test("Bing and Startpage remain explicitly enabled", () => {
  assert.match(settings, /- name: bing\n\s+disabled: false/);
  assert.match(settings, /- name: startpage\n\s+disabled: false/);
});

test("both retained engines have bounded five-second timeouts", () => {
  const timeouts = settings.match(/timeout: 5\.0/g) || [];
  assert.equal(timeouts.length, 2);
});
