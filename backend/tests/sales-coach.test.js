import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
const source=readFileSync(new URL("../../leadpilot/phase32-35/sales-coach.js",import.meta.url),"utf8");
const sandbox={window:{}};
runInNewContext(source,sandbox);
const build=sandbox.window.UrbanLeadsSalesCoach.buildReport;
test("sales coach reports only CRM-grounded counts and avoids small-sample conversion claims",()=>{
 const report=build([
  {id:"1",status:"New",phone:"",email:"",followup_at:null},
  {id:"2",status:"Follow-up",phone:"123",email:"",followup_at:"2026-12-06T10:00:00Z"},
  {id:"3",status:"Won"}
 ],new Date("2026-12-07T10:00:00Z"));
 assert.deepEqual({...report.metrics},{total:3,open:2,overdue:1,missingContact:1,won:1,lost:0,closed:1});
 assert.ok(report.actions.some(x=>x.title==="Respond to new enquiries first"));
 assert.ok(report.actions.some(x=>x.title==="Recover overdue follow-ups"));
 assert.ok(report.actions.some(x=>x.title==="Build a reliable conversion baseline"));
 assert.ok(!report.actions.some(x=>x.title==="Review recorded outcomes"));
});
test("sales coach suggests a safe enquiry path when CRM is empty",()=>{
 const report=build([],new Date("2026-12-07T10:00:00Z"));
 assert.equal(report.metrics.total,0);
 assert.equal(report.actions[0].target,"share");
 assert.match(report.actions[0].detail,/not a promise of leads/);
});
test("closed records are excluded from open pipeline and contact completeness",()=>{
 const report=build([{status:"Lost",phone:"",email:""},{status:"Won",phone:"123"}],new Date());
 assert.equal(report.metrics.open,0);
 assert.equal(report.metrics.missingContact,0);
});
const page=readFileSync(new URL("../../index.html",import.meta.url),"utf8");
test("dashboard mounts the evidence-based sales coach",()=>{
 assert.ok(page.includes('id="salesCoachPanel"'));
 assert.ok(page.includes('<script src="/leadpilot/phase32-35/sales-coach.js"></script>'));
 assert.ok(page.includes("UrbanLeadsSalesCoach?.buildReport(ls,new Date())"));
});
