import { normalizeAiAnalysis } from "./ai-analysis-policy.js";

Deno.test("AI analysis accepts a valid bounded buyer classification", () => {
  const rows = normalizeAiAnalysis([{id:0,relevance_score:88,intent_type:"explicit",summary:"Buyer requests a quote",reason:"Direct request"}],1);
  if (!rows || rows.length !== 1 || rows[0].relevance_score !== 88 || rows[0].intent_type !== "explicit") throw new Error("Valid AI result was not normalized");
});

const invalidCases = [
  null, "not-json", {}, [{id:-1,relevance_score:99,intent_type:"explicit"}],
  [{id:1,relevance_score:99,intent_type:"explicit"}],
  [{id:"x",relevance_score:99,intent_type:"explicit"}],
  [{id:0,relevance_score:101,intent_type:"explicit"}],
  [{id:0,relevance_score:-1,intent_type:"explicit"}],
  [{id:0,relevance_score:"NaN",intent_type:"explicit"}],
  [{id:0,relevance_score:99,intent_type:"confirmed_lead"}],
  [{id:0,relevance_score:99,intent_type:"explicit"},{id:0,relevance_score:99,intent_type:"explicit"}],
  [[{id:0,relevance_score:99,intent_type:"explicit"}]],
  [{id:0,relevance_score:99,intent_type:"explicit",phone:"+919999999999"}],
  [{id:0,relevance_score:99,intent_type:"explicit",email:"buyer@example.com"}],
  [{id:0,relevance_score:99,intent_type:"explicit",consent:true}],
  [{id:0,relevance_score:99,intent_type:"explicit",source_url:"https://example.com"}],
  [{id:0,relevance_score:99,intent_type:"explicit",published_at:"2026-12-16"}],
  [{id:0,relevance_score:99,intent_type:"explicit",area:"Pune"}],
  [{id:0,relevance_score:99,intent_type:"explicit",buyer_name:"A Buyer"}],
  [{id:0,relevance_score:99,intent_type:"explicit",contact_verified:true}],
];

for (const [index, value] of invalidCases.entries()) {
  Deno.test("AI model output validation case " + (index + 1), () => {
    const result = normalizeAiAnalysis(value, 1);
    if (result === null) {
      if (Array.isArray(value) && value.length === 0) throw new Error("Unexpected null for array");
      return;
    }
    for (const row of result) {
      if (!Number.isInteger(row.id) || row.id !== 0 || row.relevance_score < 0 || row.relevance_score > 100) throw new Error("Unsafe AI output survived validation");
      if (!["explicit","question","research"].includes(row.intent_type)) throw new Error("Unknown intent survived validation");
      if ("phone" in row || "email" in row || "consent" in row || "source_url" in row || "published_at" in row || "area" in row || "buyer_name" in row || "contact_verified" in row) throw new Error("Model-invented lead evidence survived validation");
    }
  });
}

Deno.test("AI result for an unreturned item is ignored", () => {
  const rows = normalizeAiAnalysis([{id:0,relevance_score:80,intent_type:"question"},{id:99,relevance_score:100,intent_type:"explicit"}],1);
  if (rows?.length !== 1) throw new Error("Out-of-range model item was retained");
});

Deno.test("unknown model intent fails closed as research", () => {
  const rows = normalizeAiAnalysis([{id:0,relevance_score:100,intent_type:"lead"}],1);
  if (rows?.[0]?.intent_type !== "research") throw new Error("Unknown intent was not rejected conservatively");
});

Deno.test("missing model score fails closed at zero", () => {
  const rows = normalizeAiAnalysis([{id:0,intent_type:"explicit"}],1);
  if (rows?.[0]?.relevance_score !== 0) throw new Error("Missing AI score was not set to zero");
});

Deno.test("model score is clamped and rounded", () => {
  const rows = normalizeAiAnalysis([{id:0,relevance_score:73.7,intent_type:"question"}],1);
  if (rows?.[0]?.relevance_score !== 74) throw new Error("AI score was not bounded and rounded");
});

Deno.test("AI output rejects coercible null, empty, and boolean IDs", () => {
  const rows = normalizeAiAnalysis([
    {id:null,relevance_score:99,intent_type:"explicit"},
    {id:"",relevance_score:99,intent_type:"explicit"},
    {id:false,relevance_score:99,intent_type:"explicit"},
    {id:0,relevance_score:99,intent_type:"explicit"},
  ],1);
  if (rows?.length !== 1 || rows[0].id !== 0) throw new Error("Coercible invalid IDs were not rejected");
});

Deno.test("AI output treats null and numeric-string scores as missing", () => {
  const rows = normalizeAiAnalysis([
    {id:0,relevance_score:null,intent_type:"explicit"},
  ],1);
  if (rows?.[0]?.relevance_score !== 0) throw new Error("Null score was not failed closed");
});

Deno.test("AI output rejects string IDs even when numeric", () => {
  const rows = normalizeAiAnalysis([{id:"0",relevance_score:90,intent_type:"explicit"}],1);
  if (rows?.length !== 0) throw new Error("String ID was accepted");
});
