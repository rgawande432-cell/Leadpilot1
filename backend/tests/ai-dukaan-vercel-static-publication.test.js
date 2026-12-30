import test from "node:test";
import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";

const root = new URL("../../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

test("Vercel root deployment keeps the three AI Dukaan release pages at static root", async () => {
  for (const path of [
    "ai-dukaan-manager-for-shops.html",
    "ai-dukaan-manager.html",
    "privacy-withdrawal.html",
  ]) {
    await assert.doesNotReject(access(new URL(path, root)), `Vercel root asset missing: ${path}`);
    const html = await read(path);
    assert.match(html, /<!doctype html>/i, `${path} must be a standalone HTML document`);
  }
});

test("Vercel configuration does not redirect or rewrite AI Dukaan release routes away from root assets", async () => {
  const config = JSON.parse(await read("vercel.json"));
  assert.equal(config.outputDirectory, undefined, "Do not silently switch the static root to a different output directory");
  assert.equal(config.rewrites, undefined, "Do not rewrite the public HTML release routes away from their root files");
  assert.equal(config.redirects, undefined, "Do not redirect the public HTML release routes away from their root files");
});

test("the Cloudflare asset mirror remains byte-identical to the Vercel root release pages", async () => {
  for (const path of [
    "ai-dukaan-manager-for-shops.html",
    "ai-dukaan-manager.html",
    "privacy-withdrawal.html",
  ]) {
    assert.equal(await read(`dist/${path}`), await read(path), `dist/${path} must match the root HTML asset`);
  }
});
