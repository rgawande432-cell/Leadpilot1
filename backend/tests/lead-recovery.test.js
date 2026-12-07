import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source=readFileSync(new URL("../../leadpilot/phase32-35/lead-recovery.js",import.meta.url),"utf8");
const sandbox={window:{}};
runInNewContext(source,sandbox);
const recovery=sandbox.window.UrbanLeadsRecovery;

test("overdue and unscheduled open enquiries are surfaced",()=>{
 const now=new Date("2026-12-07T10:00:00.000Z");
 const result=recovery.classifyRecovery([
  {id:"old",status:"Follow-up",followup_at:"2026-12-06T10:00:00.000Z"},
  {id:"new",status:"New",followup_at:null},
  {id:"later",status:"Contacted",followup_at:"2026-12-08T10:00:00.000Z"},
  {id:"won",status:"Won",followup_at:"2026-12-01T10:00:00.000Z"},
  {id:"lost",status:"Lost",followup_at:null}
 ],now);
 assert.deepEqual(Array.from(result.overdue,x=>x.id),["old"]);
 assert.deepEqual(Array.from(result.unscheduled,x=>x.id),["new"]);
 assert.deepEqual(Array.from(result.upcoming,x=>x.id),["later"]);
 assert.equal(result.needsAttention,2);
});

test("default reminder is tomorrow at 10 local time and stored as ISO",()=>{
 const now=new Date(2026,11,7,15,4,0,0);
 const reminder=new Date(recovery.defaultReminderISO(now));
 assert.equal(reminder.getDate(),8);
 assert.equal(reminder.getHours(),10);
 assert.equal(reminder.getMinutes(),0);
});

test("invalid dates do not become overdue and closed leads are excluded",()=>{
 const result=recovery.classifyRecovery([
  {id:"bad",status:"New",followup_at:"not-a-date"},
  {id:"won",status:"Won",followup_at:null}
 ],new Date("2026-12-07T10:00:00Z"));
 assert.equal(result.overdue.length,0);
 assert.equal(result.unscheduled.length,1);
});

const page=readFileSync(new URL("../../index.html",import.meta.url),"utf8");

test("CRM renders missed enquiry recovery and saves reminders through existing lead records",()=>{
 assert.ok(page.includes('<script src="/leadpilot/phase32-35/lead-recovery.js"></script>'));
 assert.ok(page.includes('id="leadRecoveryPanel"'));
 assert.ok(page.includes('data-recovery-remind'));
 assert.match(page,/Schedule tomorrow · 10 AM/);
 assert.match(page,/from\('leads'\)\.update\(\{followup_at,updated_at/);
 assert.match(page,/No messages are sent automatically/);
});
