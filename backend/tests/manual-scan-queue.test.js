import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");

test("manual discovery action queues work for the scheduled buyer-post worker",()=>{
 const start=html.indexOf("$('queueDiscoveryScan').onclick=");
 assert.notEqual(start,-1,"manual scan button handler must exist");
 const end=html.indexOf("$('aiActivateBtn').onclick=",start);
 assert.ok(end>start,"manual scan handler must end before activation handler");
 const handler=html.slice(start,end);
 assert.match(handler,/db\.rpc\('enqueue_discovery_scan'/);
 assert.match(handler,/scheduled background worker will process it/);
 assert.doesNotMatch(handler,/functions\.invoke\(['"]process-discovery-scan/);
});

test("discovery queue refresh button is wired to reload recent job status",()=>{
 const button=html.indexOf("id=\"refreshDiscoveryQueue\"");
 assert.notEqual(button,-1,"refresh queue button must exist");
 const wiring=html.indexOf("refreshQueueButton.onclick=async()=>",button);
 assert.ok(wiring>button,"refresh queue button must have a click handler");
 assert.match(html.slice(wiring,wiring+350),/await queueStatus\(\)/);
 assert.match(html,/if\(refreshQueueButton\)\{[\s\S]*?queueStatus\(\);\}/);
});

test("password recovery uses an accessible in-app form instead of browser prompts",()=>{
 assert.match(html,/id="passwordRecoveryModal" role="dialog" aria-modal="true"/);
 assert.match(html,/id="recoveryPassword" type="password" minlength="8"/);
 assert.match(html,/id="recoveryPasswordConfirm" type="password" minlength="8"/);
 assert.match(html,/event==='PASSWORD_RECOVERY'&&session[\s\S]*?show\('passwordRecoveryModal'\)/);
 assert.match(html,/db\.auth\.updateUser\(\{password\}\)/);
 assert.match(html,/password!==confirm/);
 assert.doesNotMatch(html,/prompt\('Enter your new password/);
});
