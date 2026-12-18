import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL("../../" + path, import.meta.url), "utf8");
const orchestrator = read("supabase/functions/ai-agent-orchestrator/index.ts");
const catalog = read("supabase/functions/ai-model-catalog/index.ts");
const foundation = read("supabase/migrations/20261209150000_urbanleads_ai_agent_factory_foundation.sql");
const modelRegistry = read("supabase/migrations/20261209230000_urbanleads_model_factory_registry.sql");
const quota = read("supabase/migrations/20261211210000_urbanleads_agent_atomic_run_quota.sql");
const terminal = read("supabase/migrations/20261211220000_urbanleads_agent_atomic_terminal_state.sql");

test("Agent Factory authenticates users and verifies business ownership before execution", () => {
  for (const source of [orchestrator, catalog]) {
    assert.match(source, /auth\.getUser\(\)/);
    assert.match(source, /business\.owner_user_id !== user\.id/);
    assert.match(source, /SUPABASE_SERVICE_ROLE_KEY/);
  }
});

test("orchestrator only executes the explicitly enabled read-only audit agent", () => {
  assert.match(orchestrator, /agentId !== "lead_quality_audit"/);
  assert.match(orchestrator, /agent\.execution_mode !== "read_only"/);
  assert.match(orchestrator, /read_only_lead_quality_snapshot/);
  assert.match(orchestrator, /Discovery signals and research prospects are not verified CRM leads/);
  assert.match(orchestrator, /urbanleads_create_agent_run_with_quota/);
  assert.match(orchestrator, /urbanleads_finalize_agent_run/);
});

test("run quota is owner-scoped, bounded and serialized", () => {
  assert.match(quota, /v_owner_user_id <> p_requested_by/);
  assert.match(quota, /p_max_runs > 100/);
  assert.match(quota, /pg_advisory_xact_lock/);
  assert.match(quota, /urbanleads_ai_agent_run_events/);
});

test("terminal state is immutable and writes a matching audit event atomically", () => {
  assert.match(terminal, /WHERE id = p_run_id AND status = 'running'/);
  assert.match(terminal, /INSERT INTO public\.urbanleads_ai_agent_run_events/);
  assert.match(terminal, /REVOKE ALL ON FUNCTION/);
});

test("model catalogue explicitly disables inference until a runtime is validated", () => {
  assert.match(modelRegistry, /execution_enabled boolean not null default false/);
  assert.match(modelRegistry, /requires_owner_runtime boolean not null default true/);
  assert.match(catalog, /execution_available:/);
  assert.match(catalog, /No model is executable until a compatible owner-controlled local or self-hosted runtime is configured and validated/);
});
