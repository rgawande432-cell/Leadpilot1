import test from "node:test";
import assert from "node:assert/strict";
import { searchSearxngRawResults } from "./searxng-adapter.js";

const base = "https://search.example.test";
const token = "test-token";
const query = "Pune builder quotation";

function response(status, body) {
  const payload = body instanceof Error ? "{" : JSON.stringify(body);
  return new Response(payload, {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

test("records successful non-empty provider response and latency", async () => {
  const stats = {};
  const fetchImpl = async () => response(200, { results: [{
    url: "https://example.com/article",
    title: "Pune builder quotation information",
    content: "Pune builder quotation details for a local project",
  }] });
  await searchSearxngRawResults(query, base, token, fetchImpl, stats);
  assert.equal(stats.requestCount, 1);
  assert.equal(stats.successfulResponseCount, 1);
  assert.equal(stats.failedResponseCount || 0, 0);
  assert.ok(stats.totalLatencyMs >= 0);
  assert.ok(stats.lastSuccessAt);
});

test("distinguishes healthy empty result from provider failure", async () => {
  const stats = {};
  const fetchImpl = async () => response(200, { results: [] });
  const results = await searchSearxngRawResults(query, base, token, fetchImpl, stats);
  assert.deepEqual(results, []);
  assert.equal(stats.successfulResponseCount, 1);
  assert.equal(stats.emptyResponseCount, 1);
  assert.equal(stats.failedResponseCount || 0, 0);
});

test("records malformed provider payload separately", async () => {
  const stats = {};
  const fetchImpl = async () => response(200, { unexpected: [] });
  await assert.rejects(() => searchSearxngRawResults(query, base, token, fetchImpl, stats), /missing results/);
  assert.equal(stats.malformedResponseCount, 1);
  assert.equal(stats.failedResponseCount, 1);
});

test("records transient HTTP provider failures separately", async () => {
  const stats = {};
  const fetchImpl = async () => response(503, {});
  await assert.rejects(() => searchSearxngRawResults(query, base, token, fetchImpl, stats), /HTTP 503/);
  assert.equal(stats.failedResponseCount, 2);
  assert.equal(stats.requestCount, 2);
  assert.equal(stats.retryCount, 1);
  assert.equal(stats.transientHttpFailureCount, 2);
  assert.equal(stats.successfulResponseCount || 0, 0);
});

test("disables automatic redirects to prevent redirect-based SSRF", async () => {
 let options;
 const fetchImpl = async (_url, init) => { options=init; return response(200,{results:[]}); };
 await searchSearxngRawResults(query,base,token,fetchImpl);
 assert.equal(options.redirect,"error");
});
test("disables cached provider responses", async () => {
 let options;
 const fetchImpl = async (_url, init) => { options=init; return response(200,{results:[]}); };
 await searchSearxngRawResults(query,base,token,fetchImpl);
 assert.equal(options.cache,"no-store");
});
test("does not follow redirect responses returned by the fetch adapter", async () => {
 const fetchImpl = async (_url, init) => { assert.equal(init.redirect,"error"); return response(302,{}); };
 await assert.rejects(()=>searchSearxngRawResults(query,base,token,fetchImpl),/HTTP 302/);
});
test("keeps authorization header on the single approved endpoint request", async () => {
 let options;
 const fetchImpl = async (_url, init) => { options=init; return response(200,{results:[]}); };
 await searchSearxngRawResults(query,base,token,fetchImpl);
 assert.equal(options.headers.Authorization,"Bearer "+token);
});
test("does not send browser cookies to provider", async () => {
 let options;
 const fetchImpl = async (_url, init) => { options=init; return response(200,{results:[]}); };
 await searchSearxngRawResults(query,base,token,fetchImpl);
 assert.equal(Object.keys(options.headers).some((key)=>key.toLowerCase()==="cookie"),false);
});
test("uses GET for the search request", async () => { let options; await searchSearxngRawResults(query,base,token,async(_u,i)=>(options=i,response(200,{results:[]}))); assert.equal(options.method,"GET"); });
test("requests JSON explicitly", async () => { let options; await searchSearxngRawResults(query,base,token,async(_u,i)=>(options=i,response(200,{results:[]}))); assert.equal(options.headers.Accept,"application/json"); });
test("sends the UrbanLeads user agent", async () => { let options; await searchSearxngRawResults(query,base,token,async(_u,i)=>(options=i,response(200,{results:[]}))); assert.match(options.headers["User-Agent"],/UrbanLeadsAI/); });
test("uses only the configured search origin", async () => { let requested; await searchSearxngRawResults(query,base,token,async(u)=>(requested=u,response(200,{results:[]}))); assert.equal(new URL(requested).origin,base); });
test("uses the fixed search path", async () => { let requested; await searchSearxngRawResults(query,base,token,async(u)=>(requested=u,response(200,{results:[]}))); assert.equal(new URL(requested).pathname,"/search"); });
test("sets JSON output format", async () => { let requested; await searchSearxngRawResults(query,base,token,async(u)=>(requested=u,response(200,{results:[]}))); assert.equal(new URL(requested).searchParams.get("format"),"json"); });
test("sets safe search level two", async () => { let requested; await searchSearxngRawResults(query,base,token,async(u)=>(requested=u,response(200,{results:[]}))); assert.equal(new URL(requested).searchParams.get("safesearch"),"2"); });
test("limits provider engine selection to approved engines", async () => { let requested; await searchSearxngRawResults(query,base,token,async(u)=>(requested=u,response(200,{results:[]}))); assert.equal(new URL(requested).searchParams.get("engines"),"bing,startpage,yahoo"); });
test("bounds outgoing query length", async () => { let requested; await searchSearxngRawResults("x".repeat(900),base,token,async(u)=>(requested=u,response(200,{results:[]}))); assert.equal(new URL(requested).searchParams.get("q").length,450); });
test("rejects a missing access token before network request", async () => { let called=false; await assert.rejects(()=>searchSearxngRawResults(query,base,"",async()=>{called=true;return response(200,{results:[]});}),/ACCESS_TOKEN missing/); assert.equal(called,false); });
test("rejects a missing query before network request", async () => { let called=false; await assert.rejects(()=>searchSearxngRawResults("",base,token,async()=>{called=true;return response(200,{results:[]});}),/query is required/); assert.equal(called,false); });
test("rejects an HTTP base URL before network request", async () => { let called=false; await assert.rejects(()=>searchSearxngRawResults(query,"http://search.example.test",token,async()=>{called=true;return response(200,{results:[]});}),/HTTPS/); assert.equal(called,false); });
test("rejects credentials embedded in base URL", async () => { await assert.rejects(()=>searchSearxngRawResults(query,"https://user:pass@search.example.test",token,async()=>response(200,{results:[]})),/HTTPS/); });
test("keeps endpoint query parameters isolated from the configured base path", async () => { let requested; await searchSearxngRawResults(query,"https://search.example.test/custom/path",token,async(u)=>(requested=u,response(200,{results:[]}))); assert.equal(new URL(requested).pathname,"/search"); });
test("records redirect status as a failed provider request", async () => { const stats={}; await assert.rejects(()=>searchSearxngRawResults(query,base,token,async()=>response(307,{}),stats),/HTTP 307/); assert.equal(stats.failedResponseCount,1); });
test("retries one transient 503 and succeeds on the second attempt", async () => {
  const stats = {};
  let calls = 0;
  const fetchImpl = async () => (++calls === 1 ? response(503, {}) : response(200, { results: [] }));
  const results = await searchSearxngRawResults(query, base, token, fetchImpl, stats);
  assert.deepEqual(results, []);
  assert.equal(calls, 2);
  assert.equal(stats.retryCount, 1);
  assert.equal(stats.failedResponseCount, 1);
  assert.equal(stats.successfulResponseCount, 1);
});
test("retries a 429 after a short Retry-After delay", async () => {
  const stats = {};
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    if (calls === 1) return new Response("{}", { status: 429, headers: { "content-type": "application/json", "retry-after": "0" } });
    return response(200, { results: [] });
  };
  await searchSearxngRawResults(query, base, token, fetchImpl, stats);
  assert.equal(calls, 2);
  assert.equal(stats.retryCount, 1);
  assert.equal(stats.lastHttpStatus, 200);
});
test("does not retry when Retry-After exceeds the bounded wait budget", async () => {
  const stats = {};
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    return new Response("{}", { status: 429, headers: { "content-type": "application/json", "retry-after": "60" } });
  };
  await assert.rejects(() => searchSearxngRawResults(query, base, token, fetchImpl, stats), /HTTP 429/);
  assert.equal(calls, 1);
  assert.equal(stats.retryCount || 0, 0);
});
test("does not retry permanent client errors", async () => {
  const stats = {};
  let calls = 0;
  await assert.rejects(() => searchSearxngRawResults(query, base, token, async () => { calls++; return response(403, {}); }, stats), /HTTP 403/);
  assert.equal(calls, 1);
  assert.equal(stats.retryCount || 0, 0);
});
test("retries a transient network failure once", async () => {
  const stats = {};
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    if (calls === 1) throw new Error("fetch failed: connection reset");
    return response(200, { results: [] });
  };
  await searchSearxngRawResults(query, base, token, fetchImpl, stats);
  assert.equal(calls, 2);
  assert.equal(stats.retryCount, 1);
  assert.equal(stats.failedResponseCount, 1);
  assert.equal(stats.successfulResponseCount, 1);
});

for (const status of [500, 502, 504]) {
  test("retries transient HTTP " + status + " once", async () => {
    let calls = 0;
    const stats = {};
    await searchSearxngRawResults(query, base, token, async () => {
      calls++;
      return calls === 1 ? response(status, {}) : response(200, { results: [] });
    }, stats);
    assert.equal(calls, 2);
    assert.equal(stats.retryCount, 1);
    assert.equal(stats.successfulResponseCount, 1);
  });
}
for (const status of [400, 401, 403, 404, 405, 410, 422]) {
  test("does not retry permanent HTTP " + status, async () => {
    let calls = 0;
    const stats = {};
    await assert.rejects(() => searchSearxngRawResults(query, base, token, async () => {
      calls++;
      return response(status, {});
    }, stats), new RegExp("HTTP " + status));
    assert.equal(calls, 1);
    assert.equal(stats.retryCount || 0, 0);
  });
}
test("does not retry malformed JSON responses", async () => {
  let calls = 0;
  const stats = {};
  await assert.rejects(() => searchSearxngRawResults(query, base, token, async () => {
    calls++;
    return response(200, new Error("malformed"));
  }, stats), /invalid JSON/);
  assert.equal(calls, 1);
  assert.equal(stats.malformedResponseCount, 1);
});
test("does not retry JSON payloads missing the results array", async () => {
  let calls = 0;
  const stats = {};
  await assert.rejects(() => searchSearxngRawResults(query, base, token, async () => {
    calls++;
    return response(200, { results_missing: [] });
  }, stats), /missing results/);
  assert.equal(calls, 1);
  assert.equal(stats.failedResponseCount, 1);
});
test("does not retry HTTP-date Retry-After values beyond the wait budget", async () => {
  let calls = 0;
  const future = new Date(Date.now() + 60_000).toUTCString();
  const stats = {};
  await assert.rejects(() => searchSearxngRawResults(query, base, token, async () => {
    calls++;
    return new Response("{}", { status: 429, headers: { "content-type": "application/json", "retry-after": future } });
  }, stats), /HTTP 429/);
  assert.equal(calls, 1);
  assert.equal(stats.retryCount || 0, 0);
});
test("does not retry provider timeouts immediately", async () => {
  let calls = 0;
  const stats = {};
  await assert.rejects(() => searchSearxngRawResults(query, base, token, async () => {
    calls++;
    throw new Error("AbortError: timeout");
  }, stats), /timeout/);
  assert.equal(calls, 1);
  assert.equal(stats.timeoutCount, 1);
  assert.equal(stats.retryCount || 0, 0);
});

test("retries a transient 503 once and records the retry", async () => {
 const stats={}; let calls=0;
 const results=await searchSearxngRawResults(query,base,token,async()=>{calls++;return calls===1?response(503,{}):response(200,{results:[]});},stats);
 assert.deepEqual(results,[]); assert.equal(calls,2); assert.equal(stats.retryCount,1);
 assert.equal(stats.failedResponseCount,1); assert.equal(stats.successfulResponseCount,1);
});
test("retries a 429 when Retry-After permits a short wait", async () => {
 const stats={}; let calls=0;
 const fetchImpl=async()=>{calls++;return calls===1?new Response("{}",{status:429,headers:{"content-type":"application/json","retry-after":"0"}}):response(200,{results:[]});};
 await searchSearxngRawResults(query,base,token,fetchImpl,stats);
 assert.equal(calls,2); assert.equal(stats.retryCount,1); assert.equal(stats.transientHttpFailureCount,1);
});
test("does not retry a 429 with a long Retry-After", async () => {
 const stats={}; let calls=0;
 const fetchImpl=async()=>{calls++;return new Response("{}",{status:429,headers:{"content-type":"application/json","retry-after":"60"}});};
 await assert.rejects(()=>searchSearxngRawResults(query,base,token,fetchImpl,stats),/HTTP 429/);
 assert.equal(calls,1); assert.equal(stats.retryCount||0,0);
});
test("does not retry authentication failures", async () => {
 const stats={}; let calls=0;
 await assert.rejects(()=>searchSearxngRawResults(query,base,token,async()=>{calls++;return response(401,{});},stats),/HTTP 401/);
 assert.equal(calls,1); assert.equal(stats.retryCount||0,0);
});
test("does not retry permanent client errors", async () => {
 const stats={}; let calls=0;
 await assert.rejects(()=>searchSearxngRawResults(query,base,token,async()=>{calls++;return response(400,{});},stats),/HTTP 400/);
 assert.equal(calls,1);
});
test("retries a transient network failure once", async () => {
 const stats={}; let calls=0;
 await searchSearxngRawResults(query,base,token,async()=>{calls++;if(calls===1)throw new Error("fetch failed: network connection reset");return response(200,{results:[]});},stats);
 assert.equal(calls,2); assert.equal(stats.retryCount,1); assert.equal(stats.successfulResponseCount,1);
 assert.equal(stats.requestCount,2);
});
test("stops after the bounded number of attempts", async () => {
 const stats={}; let calls=0;
 await assert.rejects(()=>searchSearxngRawResults(query,base,token,async()=>{calls++;return response(503,{});},stats),/HTTP 503/);
 assert.equal(calls,2); assert.equal(stats.retryCount,1); assert.equal(stats.failedResponseCount,2);
});
test("does not retry malformed successful responses", async () => {
 const stats={}; let calls=0;
 await assert.rejects(()=>searchSearxngRawResults(query,base,token,async()=>{calls++;return response(200,{unexpected:[]});},stats),/missing results/);
 assert.equal(calls,1); assert.equal(stats.retryCount||0,0);
});
test("reports retry count without storing raw query or authorization values", async () => {
 const stats={}; let options;
 let calls=0;
 await searchSearxngRawResults(query,base,token,async(_url,init)=>{options=init;calls++;return calls===1?response(503,{}):response(200,{results:[]});},stats);
 assert.equal(stats.retryCount,1);
 assert.equal(JSON.stringify(stats).includes(token),false);
 assert.equal(JSON.stringify(stats).includes(query),false);
 assert.equal(options.headers.Authorization,"Bearer "+token);
});

test("parses HTTP-date Retry-After values and waits until the date", async () => {
 const stats={}; let calls=0;
 const pastDate=new Date(Date.now()-1000).toUTCString();
 const fetchImpl=async()=>{calls++;return calls===1?new Response("{}",{status:429,headers:{"content-type":"application/json","retry-after":pastDate}}):response(200,{results:[]});};
 await searchSearxngRawResults(query,base,token,fetchImpl,stats);
 assert.equal(calls,2); assert.equal(stats.retryCount,1);
});
test("does not retry early for a future HTTP-date Retry-After", async () => {
 const stats={}; let calls=0;
 const futureDate=new Date(Date.now()+60_000).toUTCString();
 const fetchImpl=async()=>{calls++;return new Response("{}",{status:429,headers:{"content-type":"application/json","retry-after":futureDate}});};
 await assert.rejects(()=>searchSearxngRawResults(query,base,token,fetchImpl,stats),/HTTP 429/);
 assert.equal(calls,1); assert.equal(stats.retryCount||0,0);
});
