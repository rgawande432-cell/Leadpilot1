import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");

test("CRM query errors preserve unavailable state instead of rendering zero metrics", () => {
  const loadStart = html.indexOf("async function load(){");
  const guard = html.indexOf("if(!q.error){", loadStart);
  const metrics = html.indexOf("const statuses=['New','Qualified','Follow-up','Contacted','Won','Lost'];", loadStart);
  const renderRows = html.indexOf("function renderLeadRows(){", metrics);
  assert.ok(loadStart >= 0 && guard > loadStart && metrics > guard && renderRows > metrics);
  const guardedMetricsBlock = html.slice(guard, renderRows);
  assert.match(guardedMetricsBlock, /}\s*else\s*{/);
  assert.match(html.slice(loadStart, guard), /CRM insights are unavailable until the enquiry query issue is fixed/);
  assert.match(guardedMetricsBlock, /'—'/);
});

test("CRM lead rows are not replaced with a misleading empty-state after a query error", () => {
  assert.match(html, /function renderLeadRows\(\)\{\s*if\(q\.error\)return;/);
});

test("failed CRM query disables exports rather than downloading an empty report", () => {
  assert.match(html, /if\(!q\.error\)[\s\S]*?}\s*else\{[\s\S]*?exportAnalytics'\)\.disabled=true;\$\('exportLeadsBtn'\)\.disabled=true;/);
});

test("CRM exports recover after a later successful data load", () => {
  const loadStart = html.indexOf("async function load(){");
  const guard = html.indexOf("if(!q.error){", loadStart);
  const metrics = html.indexOf("const statuses=['New','Qualified','Follow-up','Contacted','Won','Lost'];", guard);
  assert.ok(guard >= 0 && metrics > guard);
  assert.match(html.slice(guard, metrics), /exportAnalytics'\)\.disabled=false;\$\('exportLeadsBtn'\)\.disabled=false;/);
});
