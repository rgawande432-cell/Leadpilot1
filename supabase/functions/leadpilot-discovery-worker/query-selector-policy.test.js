import test from "node:test";
import assert from "node:assert/strict";
import { selectPublicPostSearchQueries } from "./query-builder.js";

const hosts = ["quora.com", "linkedin.com/posts", "x.com", "bsky.app/profile"];
const buyerQueries = [
  "looking for a contractor", "need an electrician", "buying a sofa",
  "need RO installation", "looking for a dentist", "need a tutor",
  "request a solar quote", "looking for a plumber", "need CCTV installation",
  "buying a laptop", "need a wedding photographer", "looking for a lawyer",
  "need home cleaning", "request AC repair", "looking for a property",
  "need a broadband connection", "looking for a CA", "need packers and movers",
  "request modular kitchen quote", "looking for a car mechanic"
];

test("20 buyer query lanes never get filled with unscoped search queries", () => {
  for (const buyerQuery of buyerQueries) {
    for (const host of hosts) {
      const scoped = `Pune ${buyerQuery} site:${host}`;
      const broad = `Pune ${buyerQuery} without source restriction`;
      const selected = selectPublicPostSearchQueries([scoped, broad], 0, 2);
      assert.deepEqual(selected, [scoped], buyerQuery + " / " + host);
    }
  }
});

test("rotates only within the scoped platform query pool", () => {
  const queries = hosts.map(host => `Pune looking for a buyer service site:${host}`);
  const selected = selectPublicPostSearchQueries(queries, 2, 3);
  assert.equal(selected.length, 3);
  assert.ok(selected.every(query => /site:/.test(query)));
  assert.deepEqual(selected, [queries[2], queries[3], queries[0]]);
});

test("uses broad queries only when no platform-scoped lane exists", () => {
  const queries = ["Pune need a contractor", "Pune looking for a builder"];
  assert.deepEqual(selectPublicPostSearchQueries(queries, 0, 2), queries);
});

test("respects a zero query budget", () => {
  assert.deepEqual(selectPublicPostSearchQueries(["site:x.com buyer"], 0, 0), []);
});

test("normalizes invalid limits and seeds without producing invalid slices", () => {
  assert.equal(selectPublicPostSearchQueries(["site:x.com buyer"], NaN, NaN).length, 1);
  assert.equal(selectPublicPostSearchQueries(["site:x.com buyer"], -3.8, 1).length, 1);
});
