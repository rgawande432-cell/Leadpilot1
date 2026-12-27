import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const vercel = JSON.parse(await readFile(new URL("../../vercel.json", import.meta.url), "utf8"));
const staticHeaders = await readFile(new URL("../../dist/_headers", import.meta.url), "utf8");

test("Vercel response policy permits same-origin microphone and camera only", () => {
  const headers = vercel.headers.find((entry) => entry.source === "/(.*)")?.headers ?? [];
  const policy = headers.find((entry) => entry.key.toLowerCase() === "permissions-policy")?.value;
  assert.ok(policy, "global Permissions-Policy header must exist");
  assert.match(policy, /(?:^|,\\s*)camera=\\(self\\)(?:,|$)/);
  assert.match(policy, /(?:^|,\\s*)microphone=\\(self\\)(?:,|$)/);
  assert.match(policy, /(?:^|,\\s*)geolocation=\\(\\)(?:,|$)/);
  assert.match(policy, /(?:^|,\\s*)payment=\\(\\)(?:,|$)/);
  assert.match(policy, /(?:^|,\\s*)usb=\\(\\)(?:,|$)/);
  assert.doesNotMatch(policy, /camera=\\*|microphone=\\*/);
});

test("static-host fallback headers retain the same-origin device permissions", () => {
  const policyLine = staticHeaders.split(/\\r?\\n/).find((line) => /^\\s*Permissions-Policy:/i.test(line));
  assert.ok(policyLine, "dist/_headers must define Permissions-Policy");
  assert.match(policyLine, /camera=\\(self\\)/);
  assert.match(policyLine, /microphone=\\(self\\)/);
  assert.match(policyLine, /geolocation=\\(\\)/);
});
