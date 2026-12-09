import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Script } from "node:vm";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const client = readFileSync(new URL("../../leadpilot/phase32-35/agent-factory.js", import.meta.url), "utf8");
const modelCatalog = readFileSync(new URL("../../supabase/functions/ai-model-catalog/index.ts", import.meta.url), "utf8");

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

test("dashboard exposes a business-scoped Model Factory catalogue", () => {
  assert.ok(html.includes('id="modelFactoryHeading"'));
  assert.ok(html.includes('id="loadModelCatalog"'));
  assert.ok(html.includes('id="modelFactoryResults"'));
  assert.ok(client.includes('ai-model-catalog'));
  assert.ok(client.includes('renderModelCatalog'));
  assert.ok(!client.includes("SUPABASE_SERVICE_ROLE_KEY"));
});

test("Model Factory endpoint authenticates and checks business ownership before reading models", () => {
  assert.ok(modelCatalog.includes('auth.getUser()'));
  assert.ok(modelCatalog.includes('business.owner_user_id !== user.id'));
  assert.ok(modelCatalog.includes('urbanleads_ai_models'));
  assert.ok(modelCatalog.includes('execution_enabled'));
  assert.ok(!modelCatalog.includes('OPENAI_API_KEY'));
  assert.ok(!modelCatalog.includes('fetch("https://'));
});

test("Model Factory Edge Function TypeScript parses as JavaScript structure", () => {
  const stripped = modelCatalog.replace(/^import .*;\s*/gm, "").replace(/:\s*(?:Request|string|number|boolean|Record<string, unknown>)\b/g, "");
  assert.doesNotThrow(() => new Script(stripped, { filename: "ai-model-catalog.ts" }));
});
