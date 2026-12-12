import test from "node:test";import assert from "node:assert/strict";import{isSourceCoolingDown,sourceRunStatus,allAttemptedSourcesFailed}from"../../supabase/functions/leadpilot-discovery-worker/source-health-policy.js";
test("source cooldown activates after repeated failures for 30 minutes",()=>{const now=Date.parse("2026-12-02T10:00:00Z");assert.equal(isSourceCoolingDown({status:"failed",consecutive_failures:1,last_checked_at:"2026-12-02T09:55:00Z"},now),false);assert.equal(isSourceCoolingDown({status:"failed",consecutive_failures:2,last_checked_at:"2026-12-02T09:55:00Z"},now),true);assert.equal(isSourceCoolingDown({status:"failed",consecutive_failures:3,last_checked_at:"2026-12-02T09:20:00Z"},now),false);});
test("cooldown helper never skips healthy or disabled sources",()=>{assert.equal(isSourceCoolingDown({status:"healthy",consecutive_failures:4,last_checked_at:"2026-12-02T09:55:00Z"},Date.parse("2026-12-02T10:00:00Z")),false);assert.equal(sourceRunStatus(false,0,0), "disabled");assert.equal(sourceRunStatus(true,2,1),"degraded");});
test("all attempted sources failing marks the run failed, including an optional provider",()=>{
 assert.equal(allAttemptedSourcesFailed([{source:"searxng",successes:0,failures:4},{source:"bluesky",successes:0,failures:3}]),true);
 assert.equal(allAttemptedSourcesFailed([{source:"searxng",successes:1,failures:3},{source:"bluesky",successes:0,failures:2}]),false);
 assert.equal(allAttemptedSourcesFailed([{source:"tavily",successes:0,failures:1}]),true);
 assert.equal(allAttemptedSourcesFailed([]),false);
 assert.equal(allAttemptedSourcesFailed([{source:"cooldown",successes:0,failures:0}]),false);
});


test("source health decisions safely handle malformed counters and timestamps",()=>{
 const now=Date.parse("2026-12-02T10:00:00Z");
 assert.equal(isSourceCoolingDown(null,now),false);
 assert.equal(isSourceCoolingDown({status:"failed",consecutive_failures:Infinity,last_checked_at:"2026-12-02T09:55:00Z"},now),false);
 assert.equal(isSourceCoolingDown({status:"failed",consecutive_failures:2,last_checked_at:"invalid"},now),false);
 assert.equal(isSourceCoolingDown({status:"failed",consecutive_failures:2,last_checked_at:"2026-12-02T10:05:00Z"},now),false);
 assert.equal(sourceRunStatus(true,NaN,Infinity),"not_connected");
 assert.equal(sourceRunStatus(true,2,Infinity),"degraded");
 assert.equal(allAttemptedSourcesFailed([null]),false);
 assert.equal(allAttemptedSourcesFailed([{successes:0,failures:0}]),false);
});

test("source cooldown respects exact expiration boundary",()=>{
 const checked=Date.parse("2026-12-02T09:30:00Z"),now=Date.parse("2026-12-02T10:00:00Z");
 assert.equal(isSourceCoolingDown({status:"failed",consecutive_failures:2,last_checked_at:new Date(checked).toISOString()},now),false);
});

test("all-source failure aggregation rejects malformed success and failure counters",()=>{
 assert.equal(allAttemptedSourcesFailed([{successes:Infinity,failures:2}]),false);
 assert.equal(allAttemptedSourcesFailed([{successes:NaN,failures:2}]),false);
 assert.equal(allAttemptedSourcesFailed([{successes:"",failures:2}]),false);
 assert.equal(allAttemptedSourcesFailed([{successes:0,failures:Infinity}]),false);
 assert.equal(allAttemptedSourcesFailed([{successes:0,failures:""}]),false);
 assert.equal(allAttemptedSourcesFailed([{successes:0,failures:2}]),true);
});

test("source run status never reports healthy when counters are malformed",()=>{
 assert.equal(sourceRunStatus(true,2,Infinity),"degraded");
 assert.equal(sourceRunStatus(true,2,""),"degraded");
 assert.equal(sourceRunStatus(true,NaN,0),"not_connected");
 assert.equal(sourceRunStatus(true,0,Infinity),"not_connected");
 assert.equal(sourceRunStatus(true,2,1),"degraded");
 assert.equal(sourceRunStatus(true,2,0),"healthy");
});
