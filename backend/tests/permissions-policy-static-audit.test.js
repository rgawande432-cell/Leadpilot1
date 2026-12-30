import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const vercel = JSON.parse(await readFile(new URL("../../vercel.json", import.meta.url), "utf8"));
const staticHeaders = await readFile(new URL("../../dist/_headers", import.meta.url), "utf8");

test("Vercel response policy denies device access globally and allows only the AI Dukaan workspace", () => {
  const globalHeaders = vercel.headers.find((entry) => entry.source === "/(.*)")?.headers ?? [];
  const globalPolicy = globalHeaders.find((entry) => entry.key.toLowerCase() === "permissions-policy")?.value;
  assert.ok(globalPolicy, "global Permissions-Policy header must exist");
  assert.match(globalPolicy, /(?:^|,\s*)camera=\(\)(?:,|$)/);
  assert.match(globalPolicy, /(?:^|,\s*)microphone=\(\)(?:,|$)/);
  assert.match(globalPolicy, /(?:^|,\s*)geolocation=\(\)(?:,|$)/);
  assert.match(globalPolicy, /(?:^|,\s*)payment=\(\)(?:,|$)/);
  assert.match(globalPolicy, /(?:^|,\s*)usb=\(\)(?:,|$)/);

  const workspaceHeaders = vercel.headers.find((entry) => entry.source === "/ai-dukaan-manager.html")?.headers ?? [];
  const workspacePolicy = workspaceHeaders.find((entry) => entry.key.toLowerCase() === "permissions-policy")?.value;
  assert.ok(workspacePolicy, "AI Dukaan workspace must explicitly opt in to camera and microphone");
  assert.match(workspacePolicy, /(?:^|,\s*)camera=\(self\)(?:,|$)/);
  assert.match(workspacePolicy, /(?:^|,\s*)microphone=\(self\)(?:,|$)/);
});

test("static-host fallback headers deny device access globally and allow only AI Dukaan workspace", () => {
  const lines = staticHeaders.split(/\r?\n/);
  const globalPolicy = lines.find((line) => /^\s*Permissions-Policy:/i.test(line));
  assert.ok(globalPolicy, "dist/_headers must define global Permissions-Policy");
  assert.match(globalPolicy, /camera=\(\)/);
  assert.match(globalPolicy, /microphone=\(\)/);
  const routeIndex = lines.indexOf("/ai-dukaan-manager.html");
  assert.ok(routeIndex >= 0, "AI Dukaan workspace policy block must exist");
  const routePolicy = lines.slice(routeIndex + 1).find((line) => /^\s*Permissions-Policy:/i.test(line));
  assert.ok(routePolicy, "AI Dukaan workspace must explicitly allow same-origin device permissions");
  assert.match(routePolicy, /camera=\(self\)/);
  assert.match(routePolicy, /microphone=\(self\)/);
  assert.match(globalPolicy, /geolocation=\(\)/);
});
