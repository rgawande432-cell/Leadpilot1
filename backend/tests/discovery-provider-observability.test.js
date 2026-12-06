import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync(new URL("../../supabase/functions/leadpilot-discovery-worker/index.ts", import.meta.url), "utf8");

test("discovery reports distinguish provider results from approved public-post URLs", () => {
  assert.match(worker, /provider_results_returned:all\.length/);
  assert.match(worker, /approved_public_post_urls:unique\.size/);
  assert.match(worker, /rejected_non_post_results:Math\.max\(0,all\.length-unique\.size\)/);
});

test("non-post search results are explained without being promoted to prospects", () => {
  assert.match(worker, /Search providers returned \$\{all\.length\} result\(s\), but none matched the approved public-post URL policy/);
  assert.match(worker, /No raw result was promoted to a prospect or lead/);
});

test("free-first worker never enables paid Tavily as a discovery provider", () => {
  assert.match(worker, /\.in\("source_key",\["searxng_self_hosted","bluesky_public_search"\]\)/);
  assert.match(worker, /const tavilyApproved=false/);
  assert.match(worker, /const provider=searxngApproved\?"searxng_customer_posts":blueskyApproved\?"bluesky_customer_posts":"none"/);
});


test("worker authenticates before retrieving provider credentials from Vault", () => {
  const auth = worker.indexOf("verify_leadpilot_discovery_worker_token");
  const vault = worker.indexOf("get_urbanleads_searxng_api_key");
  assert.ok(auth >= 0 && vault > auth, "token verification must happen before Vault secret retrieval");
});

test("SearXNG search covers approved public-post sites and excludes unreviewed networks",()=>{
 assert.ok(worker.includes("site:quora.com OR site:linkedin.com/posts OR site:x.com OR site:bsky.app/profile"));
 assert.ok(worker.includes("-reddit -facebook -instagram"));
});
test("SearXNG and Bluesky are searched independently when both are approved",()=>{
 assert.ok(worker.includes("if(searxngApproved)"));
 assert.ok(worker.includes("if(blueskyApproved)"));
 assert.ok(!worker.includes('else if(provider==="bluesky_customer_posts")'));
});
test("provider failure is reported only when every available provider attempt fails",()=>{
 assert.ok(worker.includes("attemptedProviderSuccesses.every((count)=>count===0)"));
});

test("Bluesky lead freshness uses the original post creation timestamp, not index time",async()=>{
 const {content}=await readFile(new URL("../../supabase/functions/leadpilot-discovery-worker/index.ts",import.meta.url),"utf8");
 assert.ok(content.includes("date:post.record?.createdAt||\"\""));
 assert.ok(!content.includes("date:post.indexedAt||post.record?.createdAt"));
});
