import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const marketing = await read("../../ai-dukaan-manager-for-shops.html");
const workspace = await read("../../ai-dukaan-manager.html");
const privacy = await read("../../privacy-withdrawal.html");
const vercel = JSON.parse(await read("../../vercel.json"));
const staticHeaders = await read("../../dist/_headers");

test("AI Dukaan public marketing route is indexable and links to workspace and privacy", () => {
  assert.match(marketing, /<meta name="robots" content="index,follow/);
  assert.match(marketing, /href="\/ai-dukaan-manager\.html"/);
  assert.match(marketing, /href="\/privacy-withdrawal\.html"/);
  assert.match(marketing, /id="privacy-and-device-access"/);
});

test("AI Dukaan workspace stays non-indexable and stock actions require owner review", () => {
  assert.match(workspace, /<meta name="robots" content="noindex,follow"/);
  assert.match(workspace, /I reviewed the product, quantity, action and location\. I authorize this stock change\./);
  assert.match(workspace, /I checked the supplier, location, product mapping, quantities and unit costs\./);
});

test("device capture is opt-in and camera/speech resources are cleaned up", () => {
  assert.match(workspace, /\$\("listen"\)\.onclick/);
  assert.match(workspace, /\$\("startBarcode"\)\.onclick/);
  assert.match(workspace, /document\.addEventListener\("visibilitychange"/);
  assert.match(workspace, /window\.addEventListener\("pagehide",\(\)=>\{stopBarcodeCamera\(\);stopSpeechRecognition\(\);\}\)/);
  assert.match(workspace, /event==="SIGNED_OUT"\)\{stopBarcodeCamera\(\);stopSpeechRecognition\(\);\}/);
  assert.match(workspace, /function stopBarcodeCamera\(\)/);
  assert.match(workspace, /function stopSpeechRecognition\(\)/);
});

test("public privacy copy discloses optional camera, microphone, OCR and browser-provider processing", () => {
  assert.match(marketing, /camera access only after you start the barcode scanner/i);
  assert.match(marketing, /microphone access only after you start voice input/i);
  assert.match(marketing, /OCR library is loaded from a third-party CDN/i);
  assert.match(marketing, /Browser speech recognition may process audio under your browser provider's privacy terms/i);
  assert.match(marketing, /messages are not sent automatically/i);
});

test("buyer-sharing UI communicates consent and privacy-withdrawal gating", () => {
  assert.match(workspace, /buyer-request opt-in enabled/i);
  assert.match(workspace, /Verified privacy-withdrawal requests are held back/i);
  assert.match(workspace, /verified contact-sharing consent/i);
  assert.match(privacy, /does not accept a new contact destination/i);
  assert.match(privacy, /Contact sharing is stopped after an authorized operator approves it/i);
});

test("device permissions are denied globally and allowed only on the workspace route", () => {
  const globalHeaders = vercel.headers.find((entry) => entry.source === "/(.*)")?.headers ?? [];
  const globalPolicy = globalHeaders.find((entry) => entry.key.toLowerCase() === "permissions-policy")?.value ?? "";
  const workspaceHeaders = vercel.headers.find((entry) => entry.source === "/ai-dukaan-manager.html")?.headers ?? [];
  const workspacePolicy = workspaceHeaders.find((entry) => entry.key.toLowerCase() === "permissions-policy")?.value ?? "";
  assert.match(globalPolicy, /camera=\(\)/);
  assert.match(globalPolicy, /microphone=\(\)/);
  assert.match(workspacePolicy, /camera=\(self\)/);
  assert.match(workspacePolicy, /microphone=\(self\)/);

  const lines = staticHeaders.split(/\r?\n/);
  const staticGlobal = lines.find((line) => /^\s*Permissions-Policy:/i.test(line)) ?? "";
  const routeIndex = lines.indexOf("/ai-dukaan-manager.html");
  const staticWorkspace = lines.slice(routeIndex + 1).find((line) => /^\s*Permissions-Policy:/i.test(line)) ?? "";
  assert.match(staticGlobal, /camera=\(\)/);
  assert.match(staticGlobal, /microphone=\(\)/);
  assert.match(staticWorkspace, /camera=\(self\)/);
  assert.match(staticWorkspace, /microphone=\(self\)/);
});

test("Cloudflare static-assets bundle contains the AI Dukaan public, workspace and privacy routes", async () => {
  const [distMarketing, distWorkspace, distPrivacy] = await Promise.all([
    read("../../dist/ai-dukaan-manager-for-shops.html"),
    read("../../dist/ai-dukaan-manager.html"),
    read("../../dist/privacy-withdrawal.html"),
  ]);
  assert.equal(distMarketing, marketing, "Cloudflare marketing asset must match the reviewed source page");
  assert.equal(distWorkspace, workspace, "Cloudflare workspace asset must match the reviewed source page");
  assert.equal(distPrivacy, privacy, "Cloudflare privacy asset must match the reviewed source page");
});
