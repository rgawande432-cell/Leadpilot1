import test from "node:test";
import assert from "node:assert/strict";
import { createGatewayServer } from "../../infra/searxng/gateway/server.mjs";

async function withServer(options, run) {
  const server = createGatewayServer(options);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  try {
    await run("http://127.0.0.1:" + address.port);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

const env = {
  ACCESS_TOKEN: "a".repeat(64),
  SEARXNG_INTERNAL_URL: "http://searxng.internal",
  MAX_REQUESTS_PER_MINUTE: "2",
};

test("gateway rejects requests without the bearer token", async () => {
  await withServer({ env, fetchImpl: async () => { throw new Error("must not call upstream"); } }, async (base) => {
    const response = await fetch(base + "/search?q=buyer");
    assert.equal(response.status, 401);
  });
});

test("gateway forwards only constrained JSON search parameters", async () => {
  let called;
  await withServer({
    env,
    fetchImpl: async (url, options) => {
      called = { url: String(url), options };
      return new Response(JSON.stringify({ results: [{ title: "public post" }] }), {
        status: 200, headers: { "content-type": "application/json" },
      });
    },
  }, async (base) => {
    const response = await fetch(base + "/search?q=" + encodeURIComponent("need a plumber Pune") + "&format=html", { headers: { authorization: "Bearer " + env.ACCESS_TOKEN } });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { results: [{ title: "public post" }] });
    const target = new URL(called.url);
    assert.equal(target.origin, "http://searxng.internal");
    assert.equal(target.searchParams.get("format"), "json");
    assert.equal(target.searchParams.get("categories"), "general");
    assert.equal(target.searchParams.get("safesearch"), "2");
    assert.equal(target.searchParams.get("q"), "need a plumber Pune");
    assert.equal(called.options.headers.authorization, undefined);
    assert.ok(called.options.headers["x-real-ip"], "gateway must forward its peer IP to SearXNG");
  });
});

test("gateway rejects empty and oversized queries", async () => {
  await withServer({ env, fetchImpl: async () => { throw new Error("must not call upstream"); } }, async (base) => {
    const headers = { authorization: "Bearer " + env.ACCESS_TOKEN };
    assert.equal((await fetch(base + "/search", { headers })).status, 400);
    assert.equal((await fetch(base + "/search?q=" + "x".repeat(501), { headers })).status, 400);
  });
});

test("gateway applies a per-process request limit", async () => {
  await withServer({
    env,
    fetchImpl: async () => new Response(JSON.stringify({ results: [] }), { status: 200 }),
  }, async (base) => {
    const headers = { authorization: "Bearer " + env.ACCESS_TOKEN };
    assert.equal((await fetch(base + "/search?q=one", { headers })).status, 200);
    assert.equal((await fetch(base + "/search?q=two", { headers })).status, 200);
    assert.equal((await fetch(base + "/search?q=three", { headers })).status, 429);
  });
});

test("health endpoint reflects upstream health", async () => {
  await withServer({ env, fetchImpl: async () => new Response("ok", { status: 200 }) }, async (base) => {
    const response = await fetch(base + "/healthz");
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true });
  });
});
