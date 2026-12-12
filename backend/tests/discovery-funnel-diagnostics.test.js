import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync(new URL("../../supabase/functions/leadpilot-discovery-worker/index.ts", import.meta.url), "utf8");

test("discovery run reports each funnel stage independently", () => {
  for (const field of [
    "provider_results_returned",
    "qualification_rejected_candidates",
    "qualified_candidates",
    "existing_qualified_candidates",
    "qualified_signals_upserted",
    "new_qualified_signals",
    "prospect_records_created",
    "crm_leads_created",
  ]) assert.ok(worker.includes(field), field);
});

test("public discovery never reports a CRM lead as created", () => {
  assert.match(worker, /crm_leads_created:0/);
  assert.match(worker, /verified_leads_created:0/);
});

test("prospect review remains separate from contact verification and buyer consent", () => {
  assert.match(worker, /buyer_consent_required:true/);
  assert.match(worker, /contact_verification_required:true/);
  assert.match(worker, /conversion_boundary:/);
  assert.match(worker, /needs_contact_verification/);
});
