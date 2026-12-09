import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Script } from "node:vm";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const client = readFileSync(new URL("../../leadpilot/phase32-35/agent-factory.js", import.meta.url), "utf8");

test("dashboard exposes a business-scoped Agent Factory panel", () => {
  assert.ok(html.includes('id="agentFactoryPanel"'));
  assert.ok(html.includes('id="agentFactoryBusiness"'));
  assert.ok(html.includes('id="runLeadQualityAudit"'));
  assert.ok(html.includes('/leadpilot/phase32-35/agent-factory.js'));
});

test("Agent Factory client only invokes the implemented read-only audit", () => {
  assert.ok(client.includes('ai-agent-orchestrator'));
  assert.ok(client.includes('agent_id: "lead_quality_audit"'));
  assert.ok(client.includes('owner_user_id'));
  assert.ok(client.includes('No leads are created or modified') || html.includes('No leads are created or modified'));
  assert.ok(!client.includes("SUPABASE_SERVICE_ROLE_KEY"));
  assert.ok(!client.includes("OPENAI_API_KEY"));
});

test("Agent Factory client JavaScript parses", () => {
  assert.doesNotThrow(() => new Script(client, { filename: "agent-factory.js" }));
});
